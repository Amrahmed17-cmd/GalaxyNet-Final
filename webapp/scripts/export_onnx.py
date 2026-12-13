"""Export both trained PyTorch models to ONNX so the Node.js server can run them.

Run from the project root:
    python webapp/scripts/export_onnx.py
"""

import json
from pathlib import Path

import torch

from galaxy_models import CLASS_NAMES, MODELS, load_model

OUT_DIR = Path(__file__).resolve().parents[1] / "server" / "models"


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    meta = {"class_names": CLASS_NAMES, "models": {}}

    for key, spec in MODELS.items():
        model = load_model(key)
        size = spec["image_size"]
        dummy = torch.randn(1, 3, size, size)
        onnx_path = OUT_DIR / f"{key}.onnx"

        torch.onnx.export(
            model,
            (dummy,),
            str(onnx_path),
            input_names=["input"],
            output_names=["logits"],
            dynamic_axes={"input": {0: "batch"}, "logits": {0: "batch"}},
            opset_version=17,
            dynamo=False,
        )

        meta["models"][key] = {
            "label": spec["label"],
            "file": onnx_path.name,
            "image_size": size,
            "mean": spec["mean"],
            "std": spec["std"],
        }
        print(f"{key}: exported {onnx_path} ({onnx_path.stat().st_size / 1e6:.2f} MB)")

    with open(OUT_DIR / "model_meta.json", "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)
    print("wrote", OUT_DIR / "model_meta.json")


if __name__ == "__main__":
    main()
