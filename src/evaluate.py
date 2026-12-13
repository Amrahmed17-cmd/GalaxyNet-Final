
import numpy as np
import tensorflow as tf
import matplotlib.pyplot as plt

from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
    classification_report,
    ConfusionMatrixDisplay
)


def evaluate_model(model, dataset, class_names, model_name="Model"):
    y_true = np.concatenate([
        labels.numpy() for _, labels in dataset
    ])

    predictions = model.predict(dataset, verbose=0)
    y_pred = np.argmax(predictions, axis=1)

    labels = list(range(len(class_names)))

    results = {
        "accuracy": accuracy_score(y_true, y_pred),
        "macro_precision": precision_score(
            y_true, y_pred, average="macro", zero_division=0
        ),
        "macro_recall": recall_score(
            y_true, y_pred, average="macro", zero_division=0
        ),
        "macro_f1": f1_score(
            y_true, y_pred, average="macro", zero_division=0
        )
    }

    print(f"\n{model_name} Evaluation")
    print("-" * 35)

    for metric, value in results.items():
        print(f"{metric}: {value:.4f}")

    print("\nClassification Report:")
    print(classification_report(
        y_true,
        y_pred,
        labels=labels,
        target_names=[str(name) for name in class_names],
        zero_division=0
    ))

    cm = confusion_matrix(y_true, y_pred, labels=labels)

    display = ConfusionMatrixDisplay(
        confusion_matrix=cm,
        display_labels=class_names
    )

    display.plot(cmap="Blues", xticks_rotation=45)
    plt.title(f"{model_name} Confusion Matrix")
    plt.tight_layout()
    plt.show()

    results["confusion_matrix"] = cm
    results["classification_report"] = classification_report(
        y_true,
        y_pred,
        labels=labels,
        target_names=[str(name) for name in class_names],
        zero_division=0,
        output_dict=True
    )

    return results
