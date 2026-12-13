from pathlib import Path

import pandas as pd
import tensorflow as tf


ROOT = Path(__file__).resolve().parents[1]
IMAGE_SIZE = (224, 224)
BATCH_SIZE = 32
AUTOTUNE = tf.data.AUTOTUNE

PATHS = {
    "train": (
        ROOT / "data/train/train.csv",
        ROOT / "data/train/images",
    ),
    "validation": (
        ROOT / "data/validation/validation.csv",
        ROOT / "data/validation/Images",
    ),
    "test": (
        ROOT / "data/test/test.csv",
        ROOT / "data/test/Images",
    ),
}


def load_split(csv_path, image_dir):
    df = pd.read_csv(csv_path)
    image_paths = [str(image_dir / str(name)) for name in df["image"]]

    return image_paths, df["label"].tolist()


def preprocess_image(path, label, image_size=IMAGE_SIZE):
    image = tf.io.read_file(path)
    image = tf.io.decode_image(
        image,
        channels=3,
        expand_animations=False,
    )
    image.set_shape([None, None, 3])
    image = tf.image.resize(image, image_size)
    image = tf.keras.applications.mobilenet_v2.preprocess_input(image)

    return image, label


def create_dataset(
    paths,
    labels,
    shuffle=False,
    batch_size=BATCH_SIZE,
    image_size=IMAGE_SIZE,
):
    dataset = tf.data.Dataset.from_tensor_slices((paths, labels))

    if shuffle:
        dataset = dataset.shuffle(
            buffer_size=len(paths),
            reshuffle_each_iteration=True,
        )

    def load_and_preprocess(path, label):
        return preprocess_image(path, label, image_size=image_size)

    dataset = dataset.map(
        load_and_preprocess,
        num_parallel_calls=AUTOTUNE,
    )

    return dataset.batch(batch_size).prefetch(AUTOTUNE)


def create_data_pipeline(batch_size=BATCH_SIZE, image_size=IMAGE_SIZE):
    image_size = tuple(image_size)
    data = {}

    for split, (csv_path, image_dir) in PATHS.items():
        paths, labels = load_split(csv_path, image_dir)
        data[split] = (paths, labels)

    train_labels = data["train"][1]
    class_names = sorted(set(train_labels))
    label_to_idx = {
        label: index
        for index, label in enumerate(class_names)
    }

    datasets = {}

    for split, (paths, labels) in data.items():
        encoded_labels = [label_to_idx[label] for label in labels]

        datasets[split] = create_dataset(
            paths,
            encoded_labels,
            shuffle=(split == "train"),
            batch_size=batch_size,
            image_size=image_size,
        )

    return {
        "train_ds": datasets["train"],
        "val_ds": datasets["validation"],
        "test_ds": datasets["test"],
        "class_names": class_names,
        "num_classes": len(class_names),
        "input_shape": (image_size[0], image_size[1], 3),
        "split_sizes": {
            split: len(values[0])
            for split, values in data.items()
        },
        "label_to_idx": label_to_idx,
        "idx_to_label": {
            index: label
            for label, index in label_to_idx.items()
        },
    }


if __name__ == "__main__":
    pipeline = create_data_pipeline()

    print("Classes:", pipeline["class_names"])
    print("Number of Classes:", pipeline["num_classes"])
    print("Split Sizes:", pipeline["split_sizes"])

    images, labels = next(iter(pipeline["train_ds"]))
    print("Batch Images Shape:", images.shape)
    print("Batch Labels Shape:", labels.shape)
    print("\nData Pipeline is working successfully!")
