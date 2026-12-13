# GalaxyNet

**Galaxy morphology classification with deep learning, plus an interactive 3D web app to explore the models.**

GalaxyNet sorts telescope images of galaxies into 8 morphology classes, such as round ellipticals, barred spirals and mergers.
Two approaches are trained and compared on the same data:

1. **GalaxyCNN**: a compact convolutional network trained from scratch.
2. **MobileNetV2**: an ImageNet-pretrained network adapted through two-stage transfer learning.

The two trained models are exported to ONNX and served by a Node.js API.
A React + three.js web app lets you fly through a procedurally generated universe, inspect each model's training and test results, and classify your own galaxy images.

| | GalaxyCNN | MobileNetV2 |
|---|---|---|
| Test accuracy | **77.6%** | 65.4% |
| Top-2 accuracy | **92.1%** | 86.8% |
| Macro F1 | **0.655** | 0.579 |
| Parameters | **323K** | 2.23M |

---

## Contents

- [Dataset](#dataset)
- [Methodology](#methodology)
- [Model architectures](#model-architectures)
- [Results](#results)
- [System architecture](#system-architecture)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Limitations and future work](#limitations-and-future-work)
- [Credits](#credits)

---

## Dataset

The project uses **Galaxy Zoo 2** (images from the Sloan Digital Sky Survey, labels from Galaxy Zoo volunteers), reduced to 8 morphology classes.
Each image is a 424 × 424 px RGB cutout with the galaxy centred on a dark sky.

| Label | Class | Description | Share of images |
|---|---|---|---|
| 0 | Round Elliptical | Smooth, almost circular (E0–E2) | 21.7% |
| 1 | In-between Elliptical | Smooth, visibly stretched (E3–E5) | 25.1% |
| 2 | Cigar-shaped Elliptical | Smooth, strongly elongated (E6–E7) | 4.8% |
| 3 | Edge-on | Disk seen from the side | 10.5% |
| 4 | Barred Spiral | Arms starting at the ends of a central bar (SB) | 13.1% |
| 5 | Unbarred Spiral | Arms winding out of the bulge, no bar (SA) | 19.7% |
| 6 | Irregular | No regular shape | 3.8% |
| 7 | Merger | Two or more interacting galaxies | 1.3% |

**Splits** (155,951 images in total):

| Split | Images | Share |
|---|---|---|
| Train | 99,808 | 64% |
| Validation | 24,952 | 16% |
| Test | 31,191 | 20% |

The classes are strongly **imbalanced**: Mergers are almost 19 times rarer than In-between Ellipticals. This shapes the results (see [Results](#results)).

> The dataset (`data/`) and the resized image cache (`cache/`) are **not included** in this repository because of their size.
> See [Getting started](#getting-started) for the folder layout the code expects.

---

## Methodology

### Pipeline overview

```mermaid
flowchart LR
    A[Galaxy Zoo 2<br/>424×424 JPGs + CSV labels] --> B[Resize once<br/>and cache to disk]
    B --> C[Augment<br/>flips + rotation]
    C --> D1[GalaxyCNN<br/>160×160, from scratch]
    C --> D2[MobileNetV2<br/>224×224, transfer learning]
    D1 --> E[Evaluate on<br/>held-out test set]
    D2 --> E
    E --> F[Export to ONNX]
    F --> G[Node.js inference API]
    G --> H[3D web app]
```

### 1. Data preparation

- **Label encoding.** Each split is a CSV (`image`, `label`). Labels are mapped to contiguous indices `0–7` from the sorted set of training labels, and the mapping is saved as `class_mapping.json` next to each model.
- **Resize-once cache.** Decoding and resizing 424 px JPGs on every epoch was the main training bottleneck.
  Each image is therefore resized **once** with bilinear interpolation to the model's input size and saved as a JPEG (quality 95) in `cache/` (`galaxynet_resized/` at 160 px for the CNN, `galaxynet_224px/` at 224 px for MobileNetV2).
  Caching runs on 8 threads and writes each file atomically, so an interrupted run never leaves a broken image behind.
- **Normalisation.**
  - GalaxyCNN: pixel values scaled to `[-1, 1]` (mean 0.5, std 0.5 per channel).
  - MobileNetV2: ImageNet mean and std, so the inputs match what the pretrained backbone expects.

### 2. Data augmentation

A galaxy's class does not depend on its orientation on the sky. On the training split only, each image is randomly:

- flipped horizontally,
- flipped vertically,
- rotated by up to ±90°.

Validation and test images are only resized and normalised.

### 3. Training setup

Both models were trained in PyTorch on a single NVIDIA RTX 4060 Laptop GPU (8 GB), with:

- **Mixed precision** (`torch.autocast` + `GradScaler`) for speed and lower memory use,
- **Cross-entropy loss** and the **Adam** optimiser,
- **ReduceLROnPlateau** on validation loss,
- **Early stopping** on validation loss (patience 5), keeping the checkpoint with the lowest validation loss,
- a fixed random seed (`42`) for Python, NumPy and PyTorch.

| Setting | GalaxyCNN | MobileNetV2 |
|---|---|---|
| Input size | 160 × 160 | 224 × 224 |
| Batch size | 64 | 64 |
| Learning rate | 1e-3 | Stage 1: 1e-3, stage 2: 1e-5 |
| Weight decay (L2) | 1e-4 | — |
| LR reduction factor / patience | 0.5 / 3 | 0.2 / 3 |
| Epochs (max → run) | 20 → 20 | 15 + 15 → 11 + 15 |

#### GalaxyCNN: training from scratch

The network is trained end to end for up to 20 epochs.
Validation loss was still falling at epoch 20, which was also the best epoch (val loss 0.616, val accuracy 78.0%).

#### MobileNetV2: two-stage transfer learning

1. **Stage 1: head only.** The ImageNet backbone is frozen and only the new classifier head (10K parameters) is trained.
   Validation accuracy plateaued around 49%, and early stopping ended the stage after 11 epochs.
2. **Stage 2: fine-tuning.** The last 4 backbone blocks (`features[15:19]`: the last three inverted residual blocks and the final 1×1 convolution) are unfrozen, which makes 1.54M of the 2.23M parameters trainable.
   They are fine-tuned with a 100× lower learning rate (1e-5) for 15 epochs. Validation loss improved every epoch.

During both stages the backbone's **BatchNorm layers stay in inference mode**, so their ImageNet running statistics are not overwritten by small fine-tuning batches.
The best checkpoint is tracked across both stages.

### 4. Evaluation

The best checkpoint of each model is evaluated once on the held-out **test set (31,191 images)**:

- accuracy, top-2 accuracy and cross-entropy loss,
- macro and weighted precision, recall and F1 (macro averages weight every class equally, so they expose weak rare classes),
- per-class precision, recall, F1 and one-vs-rest ROC-AUC,
- confusion matrices,
- calibration: expected calibration error (ECE) over 10 confidence bins,
- agreement between the two models, and a simple ensemble that averages their probabilities.

`webapp/scripts/build_metrics.py` re-runs this evaluation on the exported ONNX models and writes everything to `webapp/data/metrics.json`.
`npm run parity -w server` then checks that the Node.js inference reproduces the Python predictions.

---

## Model architectures

### GalaxyCNN (from scratch): 322,536 parameters

```
Input 160×160×3
 ├─ Conv block 1: [Conv3×3(32) → BN → ReLU] ×2 → MaxPool 2×2 → Dropout2d(0.2)
 ├─ Conv block 2: [Conv3×3(64) → BN → ReLU] ×2 → MaxPool 2×2 → Dropout2d(0.2)
 ├─ Conv block 3: [Conv3×3(128) → BN → ReLU] ×2 → MaxPool 2×2 → Dropout2d(0.2)
 ├─ Global average pooling → 128
 ├─ Dense 256 → ReLU → Dropout(0.4)
 └─ Dense 8 (logits)
```

- Convolutions have no bias, because each one is followed by BatchNorm.
- Weights use Kaiming (He) normal initialisation.
- Global average pooling instead of flattening keeps the classifier small and less prone to overfitting.

### MobileNetV2 (transfer learning): 2,234,120 parameters

```
Input 224×224×3 (ImageNet-normalised)
 ├─ MobileNetV2 backbone, ImageNet-1K V2 weights (19 blocks)
 │    ├─ blocks 0–14: frozen
 │    └─ blocks 15–18: fine-tuned in stage 2 (inverted residuals 160→320 ch, then 1×1 conv → 1280)
 ├─ Global average pooling → 1280
 ├─ Dropout(0.3)
 └─ Dense 8 (logits)
```

---

## Results

All numbers are on the held-out test set (31,191 images).

| Metric | GalaxyCNN | MobileNetV2 |
|---|---|---|
| Accuracy | **77.6%** | 65.4% |
| Top-2 accuracy | **92.1%** | 86.8% |
| Macro precision / recall / F1 | **0.711 / 0.636 / 0.655** | 0.626 / 0.562 / 0.579 |
| Weighted F1 | **0.768** | 0.646 |
| Macro ROC-AUC | **0.958** | 0.925 |
| Expected calibration error | **0.72%** | 1.53% |
| Parameters | **323K** | 2.23M |
| ONNX file size | **1.29 MB** | 8.91 MB |
| CPU latency (1 image, ONNX Runtime) | 2.5 ms | **1.6 ms** |

### Per-class F1

| Class | GalaxyCNN | MobileNetV2 |
|---|---|---|
| Round Elliptical | **0.85** | 0.74 |
| In-between Elliptical | **0.81** | 0.66 |
| Cigar-shaped Elliptical | **0.61** | 0.51 |
| Edge-on | **0.84** | 0.83 |
| Barred Spiral | **0.78** | 0.58 |
| Unbarred Spiral | **0.72** | 0.58 |
| Irregular | **0.38** | 0.33 |
| Merger | 0.24 | **0.41** |

### Findings

- **The small from-scratch CNN beats the pretrained network** on almost every metric, with 7× fewer parameters.
  Galaxy images (dark sky, smooth light profiles, no everyday objects) look very different from ImageNet photos.
  The training logs support this: with only the new head trained on frozen ImageNet features, MobileNetV2 stalled near 49% validation accuracy.
  It only improved once its last blocks were fine-tuned, and it was still improving when the 15 fine-tuning epochs ended.
- **Rare classes are the weak point for both models.** The CNN finds only 28% of Irregulars and 16% of Mergers (recall).
  The loss is unweighted, so the models favour the frequent classes.
  MobileNetV2 does better on Mergers (35% recall).
- **Edge-on galaxies are easy for both models** (F1 ≈ 0.83–0.84) because their shape is so distinctive.
- **Both models are well calibrated** (ECE under 2%), so their confidence scores are meaningful.
  The web app shows these scores together with each class's test-set precision and recall.
- **The models agree on 69% of test images**, and are 84.6% accurate when they do.
  Averaging their probabilities gives 77.6% accuracy, the same as the CNN alone.

---

## System architecture

```mermaid
flowchart LR
    subgraph Client["Web client (React 19 + Vite)"]
        UI[Sections and charts]
        S3D[3D universe<br/>three.js / react-three-fiber]
    end

    subgraph Server["Inference API (Node.js + Express 5)"]
        UP[Upload<br/>multer]
        FR[Survey framing<br/>sharp]
        ORT[ONNX Runtime<br/>CPU]
        XAI[Test-time augmentation<br/>+ occlusion map]
    end

    M[(cnn.onnx<br/>mobilenetv2.onnx)]
    J[(metrics.json)]

    UI -- "POST /api/predict" --> UP --> FR --> ORT --> XAI
    UI -- "GET /api/metrics" --> J
    ORT --- M
```

### Inference API (`webapp/server`)

| Route | Purpose |
|---|---|
| `GET /api/health` | Server status and loaded models |
| `GET /api/metrics` | Every number and curve the app shows |
| `POST /api/predict` | Classify an uploaded image with `cnn`, `mobilenetv2` or `both` |

Each prediction goes through these steps:

1. **Decode**: auto-orient, flatten transparency onto black, convert to sRGB, and cap at 2048 px.
2. **Survey framing**: the models only ever saw Galaxy Zoo cutouts, so a close-up or wide-field photo is first made to look like one.
   The server measures the sky level and noise and finds the central galaxy.
   It then re-crops or pads the image so that the radius holding 90% of the galaxy's light matches the training images, and matches the survey's brightness and noise.
   Images that already look like survey cutouts are left unchanged.
   The reference statistics come from 4,000 training images (`server/models/framing.json`).
3. **Preprocess**: the same steps as in training (bilinear resize, scale to 0–1, normalise with the model's own mean and std, NCHW layout).
4. **Test-time augmentation**: the prediction is averaged over the image and its 7 rotations and mirror images.
5. **Explain**: an **occlusion-sensitivity map** slides a grey patch over a 7 × 7 grid and records how much the predicted class's probability drops, showing which regions the model relies on.
6. **Respond**: all 8 class probabilities, the confidence margin, the class's test-set precision and recall, the framing used, the exact image each model received, and, with `both`, the models' agreement and averaged ensemble prediction.

### Web client (`webapp/client`)

A single-page, scroll-driven journey through six "sectors", each with its own procedurally generated galaxy:

| Sector | Content |
|---|---|
| 00 Launch | Project overview |
| 01 The Survey | The dataset: splits, class balance, the 8 classes with real sample images |
| 02 GalaxyCNN | Architecture, training curves, confusion matrix, per-class report |
| 03 MobileNetV2 | The same panels, with the two training stages marked |
| 04 Head to head | Side-by-side metrics, per-class F1, calibration, model agreement |
| 05 Observatory | Upload an image (or pick a test galaxy) and classify it live |

Built with React 19, Vite, three.js (via `@react-three/fiber`, `drei` and `postprocessing`), Zustand for state and Lenis for smooth scrolling.

---

## Repository layout

```
GalaxyNet/
├── notebooks/                         Training and evaluation notebooks
│   ├── GalaxyNet_CNN_pytorch.ipynb        ★ GalaxyCNN: final training run (PyTorch)
│   ├── GalaxyNet_MobileNet_pytorch.ipynb  ★ MobileNetV2: final training run (PyTorch)
│   ├── GalaxyNet*.ipynb                   Earlier TensorFlow/Keras versions of the CNN
│   └── data_pipeline / train / evaluate / export.ipynb   Notebook versions of src/
├── src/                               Original TensorFlow/Keras pipeline (prototype)
│   ├── data_pipeline.py                   tf.data loading and preprocessing
│   ├── train.py                           Config-driven training with Keras callbacks
│   ├── evaluate.py                        Metrics, classification report, confusion matrix
│   └── export.py                          Save and load .keras models
├── configs/cnn.yaml                   Hyperparameters for src/train.py
├── outputs/                           Trained models and training logs
│   ├── cnn/                               galaxynet_final.pt, best checkpoint, history.csv, summaries
│   └── mobilenetv2/                       galaxynet_mobilenetv2_final.pt, best checkpoint, history.csv, summaries
├── webapp/                            3D web app + inference API (see webapp/README.md)
│   ├── client/                            React + three.js front end
│   ├── server/                            Express API, ONNX models, survey framing
│   ├── scripts/                           Python: export to ONNX, build metrics.json
│   └── data/metrics.json                  All evaluation results shown in the app
├── requirements.txt                   Python packages for the TensorFlow prototype
└── test_gpu.py                        Checks that TensorFlow can see the GPU
```

The reported models come from the two **PyTorch notebooks** (★).
`src/` holds the first TensorFlow/Keras version of the pipeline.
`src/train.py` imports `build_cnn` from a `models/cnn.py` module that is not in this repository; the Keras `build_cnn` is defined in `notebooks/GalaxyNet.ipynb`.

---

## Getting started

### Run the web app (no dataset needed)

The trained ONNX models and `metrics.json` are committed, so the app runs straight after cloning.
It needs Node.js 20.19 or newer.

```powershell
git clone https://github.com/Amrahmed17-cmd/GalaxyNet-Final.git
cd GalaxyNet-Final/webapp
npm install
npm run dev
```

Open http://localhost:5173. For a production build, run `npm run build` then `npm start`, and the app is served on http://localhost:8787.
See [`webapp/README.md`](webapp/README.md) for the full API reference and the survey-matching details.

### Retrain the models

1. **Get the data.** Place Galaxy Zoo 2 in `data/` with this layout:

   ```
   data/
   ├── train/       train.csv        images/   (000000.jpg, ...)
   ├── validation/  validation.csv   Images/
   └── test/        test.csv         Images/
   ```

   Each CSV has two columns: `image` (file name) and `label` (0–7).
   The code uses `images` for train and `Images` for validation and test, which only matters on case-sensitive file systems such as Linux.

2. **Install PyTorch** with CUDA support (see [pytorch.org](https://pytorch.org/get-started/locally/)), plus the other packages the notebooks use:

   ```powershell
   pip install torch torchvision pillow tqdm pandas numpy matplotlib scikit-learn
   ```

   `requirements.txt` lists the packages for the TensorFlow prototype in `src/`. It does not include PyTorch.

3. **Train.** Open `notebooks/GalaxyNet_CNN_pytorch.ipynb` or `notebooks/GalaxyNet_MobileNet_pytorch.ipynb` from the `notebooks/` folder and run all cells.
   The first run builds the resized-image cache in `cache/`. Models, checkpoints and logs are written to `outputs/`.

4. **Update the web app** with the new models:

   ```powershell
   python webapp/scripts/export_onnx.py
   python webapp/scripts/build_metrics.py
   cd webapp
   npm run calibrate -w server
   ```

---

## Limitations and future work

- **Class imbalance.** The loss is unweighted, so recall on Irregulars and Mergers is low.
  Class-weighted loss, focal loss or oversampling the rare classes are the obvious next steps.
- **Training length.** Both models were still improving when training stopped (best epoch = last epoch), so longer schedules would likely help.
- **Transfer learning setup.** Unfreezing more of MobileNetV2, using a higher fine-tuning learning rate, or a backbone pretrained on astronomical images could narrow the gap to the CNN.
- **Hard labels.** Galaxy Zoo provides volunteer vote fractions. Training on these soft labels instead of a single class per image could help with ambiguous galaxies, such as the boundaries between the three elliptical classes.

---

## Credits

**Team:** Amr Ahmed (235129), Sondos Nasser (235069), Salma Mohamed (235050)

**Data:** Images from the [Sloan Digital Sky Survey](https://www.sdss.org/); morphology labels from the [Galaxy Zoo 2](https://data.galaxyzoo.org/) volunteers.

**Pretrained weights:** MobileNetV2 ImageNet-1K V2 weights from [torchvision](https://pytorch.org/vision/stable/models.html).
