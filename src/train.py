import json
import random
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import tensorflow as tf
import yaml

from data_pipeline import create_data_pipeline
from export import export_model
from models.cnn import build_cnn


PROJECT_ROOT = Path(__file__).resolve().parents[1]


@dataclass
class TrainingResult:
    history: tf.keras.callbacks.History
    output_dir: Path
    checkpoint_path: Path
    history_path: Path
    summary_path: Path
    best_epoch: int
    best_monitor_value: float
    test_metrics: dict


def load_config(config_path):
    with open(config_path, "r", encoding="utf-8") as config_file:
        return yaml.safe_load(config_file)


def set_random_seed(seed):
    random.seed(seed)
    np.random.seed(seed)
    tf.keras.utils.set_random_seed(seed)


def configure_gpu():
    gpus = tf.config.list_physical_devices("GPU")

    for gpu in gpus:
        tf.config.experimental.set_memory_growth(gpu, True)

    if gpus:
        print(f"TensorFlow detected {len(gpus)} GPU(s):")
        for gpu in gpus:
            print(" -", gpu.name)
    else:
        print("No TensorFlow GPU detected. Training will use the CPU.")


def compile_model(model, training_config):
    optimizer_classes = {
        "adam": tf.keras.optimizers.Adam,
        "adamw": tf.keras.optimizers.experimental.AdamW,
        "sgd": tf.keras.optimizers.SGD,
        "rmsprop": tf.keras.optimizers.RMSprop,
    }

    optimizer_name = training_config["optimizer"].lower()
    optimizer = optimizer_classes[optimizer_name](
        learning_rate=training_config["learning_rate"]
    )

    model.compile(
        optimizer=optimizer,
        loss=training_config["loss"],
        metrics=training_config["metrics"],
    )

    return model


def build_callbacks(callback_config, output_dir):
    checkpoint_dir = output_dir / "checkpoints"
    checkpoint_dir.mkdir(parents=True, exist_ok=True)

    checkpoint_path = checkpoint_dir / callback_config["checkpoint_filename"]
    history_path = output_dir / callback_config["history_filename"]

    callbacks = [
        tf.keras.callbacks.ModelCheckpoint(
            filepath=str(checkpoint_path),
            monitor=callback_config["monitor"],
            mode=callback_config["mode"],
            save_best_only=True,
            save_weights_only=True,
            verbose=1,
        ),
        tf.keras.callbacks.EarlyStopping(
            monitor=callback_config["monitor"],
            mode=callback_config["mode"],
            patience=callback_config["early_stopping_patience"],
            restore_best_weights=True,
            verbose=1,
        ),
        tf.keras.callbacks.ReduceLROnPlateau(
            monitor=callback_config["monitor"],
            mode=callback_config["mode"],
            factor=callback_config["reduce_lr_factor"],
            patience=callback_config["reduce_lr_patience"],
            min_lr=callback_config["minimum_learning_rate"],
            verbose=1,
        ),
        tf.keras.callbacks.CSVLogger(
            filename=str(history_path),
            append=False,
        ),
    ]

    return callbacks, checkpoint_path, history_path


def train_model(model, train_ds, val_ds, config, test_ds=None, output_dir=None):
    set_random_seed(config["seed"])

    training_config = config["training"]
    callback_config = config["callbacks"]

    selected_output_dir = output_dir if output_dir is not None else config["output_dir"]
    run_dir = Path(selected_output_dir)
    run_dir.mkdir(parents=True, exist_ok=True)

    compile_model(model, training_config)
    callbacks, checkpoint_path, history_path = build_callbacks(
        callback_config,
        run_dir,
    )

    history = model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=training_config["epochs"],
        callbacks=callbacks,
        verbose=training_config["verbose"],
    )

    monitor = callback_config["monitor"]
    monitor_values = history.history[monitor]

    if callback_config["mode"] == "max":
        best_epoch_index = int(np.argmax(monitor_values))
    else:
        best_epoch_index = int(np.argmin(monitor_values))

    best_epoch = best_epoch_index + 1
    best_monitor_value = float(monitor_values[best_epoch_index])

    best_epoch_metrics = {
        metric_name: float(metric_values[best_epoch_index])
        for metric_name, metric_values in history.history.items()
    }

    test_metrics = {}
    if test_ds is not None:
        test_metrics = {
            metric_name: float(metric_value)
            for metric_name, metric_value in model.evaluate(
                test_ds,
                return_dict=True,
                verbose=1,
            ).items()
        }

    summary = {
        "model_name": model.name,
        "epochs_requested": training_config["epochs"],
        "epochs_completed": len(history.epochs),
        "monitor": monitor,
        "best_epoch": best_epoch,
        "best_monitor_value": best_monitor_value,
        "best_epoch_metrics": best_epoch_metrics,
        "test_metrics": test_metrics,
        "checkpoint_path": str(checkpoint_path),
        "history_path": str(history_path),
    }

    summary_path = run_dir / "training_summary.json"
    with open(summary_path, "w", encoding="utf-8") as summary_file:
        json.dump(summary, summary_file, indent=4)

    return TrainingResult(
        history=history,
        output_dir=run_dir,
        checkpoint_path=checkpoint_path,
        history_path=history_path,
        summary_path=summary_path,
        best_epoch=best_epoch,
        best_monitor_value=best_monitor_value,
        test_metrics=test_metrics,
    )


def save_class_mapping(pipeline, output_dir):
    mapping = {
        "class_names": pipeline["class_names"],
        "label_to_index": {
            str(label): int(index)
            for label, index in pipeline["label_to_idx"].items()
        },
        "index_to_label": {
            str(index): label
            for index, label in pipeline["idx_to_label"].items()
        },
    }

    mapping_path = output_dir / "class_mapping.json"
    with open(mapping_path, "w", encoding="utf-8") as mapping_file:
        json.dump(mapping, mapping_file, indent=4)

    return mapping_path


def main():
    config_path = PROJECT_ROOT / "configs" / "cnn.yaml"
    config = load_config(config_path)

    set_random_seed(config["seed"])
    configure_gpu()

    model_config = config["model"]
    training_config = config["training"]

    input_shape = tuple(model_config["input_shape"])
    image_size = input_shape[:2]
    batch_size = training_config["batch_size"]

    pipeline = create_data_pipeline(
        batch_size=batch_size,
        image_size=image_size,
    )

    print("\nDataset summary:")
    print("Classes:", pipeline["class_names"])
    print("Split sizes:", pipeline["split_sizes"])
    print("Batch size:", batch_size)

    model = build_cnn(
        input_shape=input_shape,
        num_classes=model_config["num_classes"],
        filters=tuple(model_config["filters"]),
        dense_units=model_config["dense_units"],
        dropout_rate=model_config["dropout_rate"],
        use_augmentation=model_config["use_augmentation"],
        l2_weight=model_config["l2_weight"],
    )

    print("\nModel architecture:")
    model.summary()

    output_dir = PROJECT_ROOT / config["output_dir"]
    result = train_model(
        model=model,
        train_ds=pipeline["train_ds"],
        val_ds=pipeline["val_ds"],
        test_ds=pipeline["test_ds"],
        config=config,
        output_dir=output_dir,
    )

    model_path = export_model(
        model,
        result.output_dir / "galaxynet_final.keras",
    )
    mapping_path = save_class_mapping(pipeline, result.output_dir)

    print("\nTraining completed successfully!")
    print("Best epoch:", result.best_epoch)
    print("Best", config["callbacks"]["monitor"], ":", result.best_monitor_value)
    print("Test metrics:", result.test_metrics)
    print("Saved model:", model_path)
    print("Saved checkpoint:", result.checkpoint_path)
    print("Saved history:", result.history_path)
    print("Saved summary:", result.summary_path)
    print("Saved class mapping:", mapping_path)


if __name__ == "__main__":
    main()
