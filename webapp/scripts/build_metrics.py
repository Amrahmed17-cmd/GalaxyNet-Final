"""Evaluate both exported models on the full test set and write everything the web app shows.

Uses the same cached, pre-resized test images the notebooks evaluated on, so the numbers match
the notebook classification reports. Run from the project root (needs onnxruntime + scikit-learn):
    python webapp/scripts/build_metrics.py
"""

import csv
import json
import shutil
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import onnxruntime as ort
import pandas as pd
from PIL import Image
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    log_loss,
    precision_recall_fscore_support,
    roc_auc_score,
)

from galaxy_models import CLASS_NAMES, MODELS, PROJECT_ROOT, OUTPUTS, load_model

WEBAPP = Path(__file__).resolve().parents[1]
DATA_OUT = WEBAPP / "data" / "metrics.json"
SAMPLES_OUT = WEBAPP / "client" / "public" / "samples"
ONNX_DIR = WEBAPP / "server" / "models"
SAMPLES_PER_CLASS = 6
SEED = 7

ARCHITECTURES = {
    "cnn": {
        "family": "Custom CNN (from scratch)",
        "pretrained": None,
        "layers": [
            {"name": "Input", "detail": "160 x 160 x 3", "kind": "input"},
            {"name": "Conv Block 1", "detail": "2 x [Conv3x3 32 + BN + ReLU], MaxPool, Dropout2d 0.2", "kind": "conv", "width": 32},
            {"name": "Conv Block 2", "detail": "2 x [Conv3x3 64 + BN + ReLU], MaxPool, Dropout2d 0.2", "kind": "conv", "width": 64},
            {"name": "Conv Block 3", "detail": "2 x [Conv3x3 128 + BN + ReLU], MaxPool, Dropout2d 0.2", "kind": "conv", "width": 128},
            {"name": "Global Avg Pool", "detail": "128", "kind": "pool"},
            {"name": "Dense", "detail": "256 + ReLU, Dropout 0.4", "kind": "dense", "width": 256},
            {"name": "Output", "detail": "8 logits -> softmax", "kind": "output", "width": 8},
        ],
        "training": {
            "optimizer": "Adam (lr 1e-3, weight decay 1e-4)",
            "batch_size": 64,
            "epochs": "20",
            "augmentation": "Random H/V flip, rotation +-90 deg",
            "normalization": "mean 0.5, std 0.5",
            "schedule": "ReduceLROnPlateau on val_loss, early stopping",
            "mixed_precision": True,
        },
    },
    "mobilenetv2": {
        "family": "MobileNetV2 (transfer learning)",
        "pretrained": "ImageNet-1K V2",
        "layers": [
            {"name": "Input", "detail": "224 x 224 x 3", "kind": "input"},
            {"name": "Stem", "detail": "Conv3x3 32, stride 2 (frozen)", "kind": "conv", "width": 32},
            {"name": "Inverted Residuals 1-14", "detail": "Depthwise-separable bottlenecks (frozen)", "kind": "frozen", "width": 96},
            {"name": "Inverted Residuals 15-17", "detail": "160 -> 320 channels (fine-tuned)", "kind": "conv", "width": 320},
            {"name": "Conv 1x1", "detail": "1280 channels (fine-tuned)", "kind": "conv", "width": 1280},
            {"name": "Global Avg Pool", "detail": "1280", "kind": "pool"},
            {"name": "Dropout + Dense", "detail": "Dropout 0.3, Linear 1280 -> 8", "kind": "output", "width": 8},
        ],
        "training": {
            "optimizer": "Adam (head lr 1e-3, fine-tune lr 1e-5)",
            "batch_size": 64,
            "epochs": "11 head + 15 fine-tuning",
            "augmentation": "Random H/V flip, rotation +-90 deg",
            "normalization": "ImageNet mean / std",
            "schedule": "Stage 1: head only; Stage 2: unfreeze last 4 blocks",
            "mixed_precision": True,
        },
    },
}


def load_images(paths, size, mean, std):
    mean = np.array(mean, dtype=np.float32).reshape(3, 1, 1)
    std = np.array(std, dtype=np.float32).reshape(3, 1, 1)

    def load(path):
        with Image.open(path) as im:
            im = im.convert("RGB")
            if im.size != (size, size):
                im = im.resize((size, size), Image.BILINEAR)
            arr = np.asarray(im, dtype=np.float32).transpose(2, 0, 1) / 255.0
        return (arr - mean) / std

    with ThreadPoolExecutor(16) as pool:
        return np.stack(list(pool.map(load, paths)))


def softmax(z):
    z = z - z.max(1, keepdims=True)
    e = np.exp(z)
    return e / e.sum(1, keepdims=True)


def predict(session, key, names):
    spec = MODELS[key]
    paths = [spec["cache_dir"] / n for n in names]
    probs = []
    batch = 512
    for i in range(0, len(paths), batch):
        x = load_images(paths[i : i + batch], spec["image_size"], spec["mean"], spec["std"])
        probs.append(softmax(session.run(None, {"input": x})[0]))
        print(f"  {key}: {min(i + batch, len(paths))}/{len(paths)}", end="\r")
    print()
    return np.concatenate(probs)


def measure_latency(session, size, runs=60):
    x = np.random.randn(1, 3, size, size).astype(np.float32)
    for _ in range(5):
        session.run(None, {"input": x})
    times = []
    for _ in range(runs):
        t = time.perf_counter()
        session.run(None, {"input": x})
        times.append((time.perf_counter() - t) * 1000)
    return float(np.median(times))


def read_history(key):
    rows = []
    with open(OUTPUTS / key / "history.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            entry = {k: (float(v) if k not in ("stage",) else v) for k, v in row.items()}
            rows.append(entry)
    # CNN history counts epochs from 0, MobileNet from 1: normalise to 1-based
    if rows and rows[0]["epoch"] == 0:
        for r in rows:
            r["epoch"] += 1
    for r in rows:
        r["epoch"] = int(r["epoch"])
        r.setdefault("stage", "train")
    return rows


def calibration(conf, correct, bins=10):
    edges = np.linspace(0, 1, bins + 1)
    out, ece = [], 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (conf > lo) & (conf <= hi)
        n = int(mask.sum())
        acc = float(correct[mask].mean()) if n else None
        avg = float(conf[mask].mean()) if n else None
        if n:
            ece += n / len(conf) * abs(acc - avg)
        out.append({"lo": float(lo), "hi": float(hi), "count": n, "accuracy": acc, "confidence": avg})
    return out, float(ece)


def main():
    test = pd.read_csv(PROJECT_ROOT / "data" / "test" / "test.csv")
    names, y = test["image"].tolist(), test["label"].to_numpy()
    labels = list(range(len(CLASS_NAMES)))

    dataset = {"name": "Galaxy Zoo 2 (8-class morphology)", "image_size": 424, "splits": {}}
    for split in ("train", "validation", "test"):
        df = pd.read_csv(PROJECT_ROOT / "data" / split / f"{split}.csv")
        counts = df["label"].value_counts().reindex(labels, fill_value=0)
        dataset["splits"][split] = {"total": int(len(df)), "per_class": [int(c) for c in counts]}
    dataset["total"] = sum(s["total"] for s in dataset["splits"].values())

    report = {"class_names": CLASS_NAMES, "dataset": dataset, "models": {}}
    all_probs = {}

    for key, spec in MODELS.items():
        print(f"Evaluating {key} on {len(names)} test images...")
        options = ort.SessionOptions()
        # The CNN's activations contain denormal floats, which are ~30x slower on x86 CPUs.
        # Flushing them to zero leaves every prediction unchanged (verified on the test set).
        options.add_session_config_entry("session.set_denormal_as_zero", "1")
        session = ort.InferenceSession(str(ONNX_DIR / f"{key}.onnx"), options, providers=["CPUExecutionProvider"])
        t0 = time.time()
        probs = predict(session, key, names)
        all_probs[key] = probs
        pred = probs.argmax(1)
        conf = probs.max(1)
        correct = pred == y

        p, r, f, s = precision_recall_fscore_support(y, pred, labels=labels, zero_division=0)
        mp, mr, mf, _ = precision_recall_fscore_support(y, pred, labels=labels, average="macro", zero_division=0)
        wp, wr, wf, _ = precision_recall_fscore_support(y, pred, labels=labels, average="weighted", zero_division=0)
        top2 = np.argsort(-probs, 1)[:, :2]
        auc_per_class = [float(roc_auc_score(y == c, probs[:, c])) for c in labels]
        cal_bins, ece = calibration(conf, correct)

        torch_model = load_model(key)
        total_params = sum(p_.numel() for p_ in torch_model.parameters())

        summary = json.loads((OUTPUTS / key / "training_summary.json").read_text(encoding="utf-8"))

        report["models"][key] = {
            "key": key,
            "label": spec["label"],
            "input_size": spec["image_size"],
            "params": int(total_params),
            "trainable_params_final": 1536328 if key == "mobilenetv2" else int(total_params),
            "onnx_size_mb": round((ONNX_DIR / f"{key}.onnx").stat().st_size / 1e6, 2),
            "latency_ms_cpu": round(measure_latency(session, spec["image_size"]), 2),
            "eval_seconds": round(time.time() - t0, 1),
            "architecture": ARCHITECTURES[key],
            "summary": {
                "best_epoch": summary["best_epoch"],
                "best_val_loss": summary["best_monitor_value"],
                "best_val_accuracy": summary["best_epoch_metrics"]["val_accuracy"],
                "epochs_completed": summary["epochs_completed"],
            },
            "test": {
                "accuracy": float(accuracy_score(y, pred)),
                "top2_accuracy": float(np.mean([y[i] in top2[i] for i in range(len(y))])),
                "loss": float(log_loss(y, probs, labels=labels)),
                "macro": {"precision": float(mp), "recall": float(mr), "f1": float(mf)},
                "weighted": {"precision": float(wp), "recall": float(wr), "f1": float(wf)},
                "macro_auc": float(np.mean(auc_per_class)),
                "per_class": [
                    {
                        "precision": float(p[c]),
                        "recall": float(r[c]),
                        "f1": float(f[c]),
                        "support": int(s[c]),
                        "auc": auc_per_class[c],
                        "mean_confidence": float(conf[pred == c].mean()) if (pred == c).any() else 0.0,
                    }
                    for c in labels
                ],
                "confusion_matrix": confusion_matrix(y, pred, labels=labels).tolist(),
                "confidence": {
                    "mean_correct": float(conf[correct].mean()),
                    "mean_incorrect": float(conf[~correct].mean()),
                    "histogram_correct": np.histogram(conf[correct], bins=10, range=(0, 1))[0].tolist(),
                    "histogram_incorrect": np.histogram(conf[~correct], bins=10, range=(0, 1))[0].tolist(),
                },
                "calibration": {"bins": cal_bins, "ece": ece},
            },
            "history": read_history(key),
        }
        m = report["models"][key]["test"]
        print(f"  accuracy {m['accuracy']:.4f}  macro-F1 {m['macro']['f1']:.4f}  macro-AUC {m['macro_auc']:.4f}")

    # Agreement between the two models
    pc, pm = all_probs["cnn"].argmax(1), all_probs["mobilenetv2"].argmax(1)
    agree = pc == pm
    report["agreement"] = {
        "rate": float(agree.mean()),
        "accuracy_when_agree": float((pc[agree] == y[agree]).mean()),
        "both_wrong": float(((pc != y) & (pm != y)).mean()),
        "only_cnn_right": float(((pc == y) & (pm != y)).mean()),
        "only_mobilenet_right": float(((pc != y) & (pm == y)).mean()),
        "ensemble_accuracy": float(((all_probs["cnn"] + all_probs["mobilenetv2"]).argmax(1) == y).mean()),
    }

    # Sample gallery: a few real test galaxies per class, with both models' verdicts
    SAMPLES_OUT.mkdir(parents=True, exist_ok=True)
    for old in SAMPLES_OUT.glob("*.jpg"):
        old.unlink()
    rng = np.random.default_rng(SEED)
    samples = []
    for c in labels:
        idx = rng.choice(np.flatnonzero(y == c), SAMPLES_PER_CLASS, replace=False)
        for i in idx:
            name = names[i]
            out_name = f"c{c}_{name}"
            shutil.copy(PROJECT_ROOT / "data" / "test" / "images" / name, SAMPLES_OUT / out_name)
            samples.append({
                "file": f"samples/{out_name}",
                "test_image": name,
                "label": int(c),
                "cnn_pred": int(pc[i]),
                "mobilenetv2_pred": int(pm[i]),
            })
    report["samples"] = samples

    DATA_OUT.parent.mkdir(parents=True, exist_ok=True)
    DATA_OUT.write_text(json.dumps(report, indent=1), encoding="utf-8")
    print("wrote", DATA_OUT, f"and {len(samples)} samples to", SAMPLES_OUT)


if __name__ == "__main__":
    main()
