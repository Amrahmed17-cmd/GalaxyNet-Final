# GalaxyNet web app

A 3D, space-themed web app for the GalaxyNet project (Computational Cognitive, deep learning).
You fly through a procedurally generated universe. Each part of the page is a sector with its own galaxy:

| Sector | What it shows |
|---|---|
| 00 Launch | The hero galaxy and the project at a glance |
| 01 The Survey | The Galaxy Zoo 2 dataset: splits, class balance, the 8 classes with real sample images |
| 02 GalaxyCNN | The custom CNN: architecture, training curves, confusion matrix, per-class report |
| 03 MobileNetV2 | The transfer-learning model: the same panels, with the two training stages marked |
| 04 Head to head | Side-by-side metrics, per-class F1, calibration, difference matrix, how often the models agree |
| 05 Observatory | Upload any galaxy image (or pick a test-set galaxy) and classify it with either model or both |

The crew credits open as an "incoming transmission" when the app starts. Replay them with **✦ Crew** in the nav bar.

## Run it

Requirements: Node.js 20.19 or newer (22 LTS or later recommended).

```powershell
cd webapp
npm install
npm run dev
```

Open http://localhost:5173. This starts both parts:

- the **web client** (Vite + React + three.js) on port 5173
- the **inference API** (Express + ONNX Runtime) on port 8787. Vite forwards `/api` requests to it.

To skip the intro while developing, open http://localhost:5173/?intro=0.

### Production build

```powershell
npm run build
npm start
```

`npm start` serves the built client and the API together on http://localhost:8787. Set `API_PORT` to change the port.

## The API

| Route | What it does |
|---|---|
| `GET /api/health` | Server status and the loaded models |
| `GET /api/metrics` | Every number and curve the app shows (from `data/metrics.json`) |
| `POST /api/predict` | Multipart form: `image` (JPG/PNG/WebP, up to 15 MB), `model` = `cnn`, `mobilenetv2` or `both`, `explain` = `false` to skip the attention map, `match` = `false` to turn survey matching off (both on by default) |

A prediction returns all 8 class probabilities, the confidence margin and uncertainty, and how reliable that predicted class was on the test set (precision and recall).
It also returns how the image was framed, the exact picture each model received (`model_view`), an occlusion-sensitivity attention map and the timings.

## Survey matching (any galaxy picture, no retraining)

Both models learned from Galaxy Zoo 2 cutouts: the galaxy centred and scaled so that 90% of its light lies within about 15% of the frame, on a dark, noisy telescope sky.
A close-up photo, a press-release picture or a wide field breaks those habits, and the models misread it.
For example, a grand-design spiral that fills the frame comes out as Irregular.
Before classification, the server makes each upload look like a survey cutout:

1. **Find the galaxy.** It measures the sky level and noise, finds the brightest central object, and measures the radius holding 90% of its light (R90).
2. **Frame it like the survey.** If the picture has a telescope-like sky and R90 is inside the range of the training cutouts, the image is used as it is (plain centre crop, identical to the notebooks).
   Otherwise the picture is re-cropped around the galaxy, or padded with sky, so that R90 matches the typical training value.
   A picture without a telescope sky (black or very clean background) is always re-framed.
3. **Match the light.** Re-framed pictures also get the survey's core brightness, sky level and sky noise.
   The noise is seeded from the image, so the same upload always gets the same answer.
4. **Average over orientations.** Each prediction averages the image and its 7 rotations and mirror images (a galaxy's class does not depend on how it is turned). Set `GALAXYNET_TTA=0` to turn this off.

The survey statistics come from 4,000 training images: `npm run calibrate -w server` measures them again and writes `server/models/framing.json`.
The Observatory has a **Survey matching** switch to compare the two behaviours, and a **Model view** that shows exactly what each model received.

`npm run parity -w server` checks that the plain pipeline (survey matching off) reproduces the Python evaluation: it compares the sample predictions stored in `metrics.json` and the accuracy on the first 600 test images.

## Folder layout

```
webapp/
  client/            React app (src/three = 3D scene, src/components = UI and charts)
  server/            Express API, ONNX models in server/models
  data/              metrics.json (everything the app shows about the models)
  scripts/           Python scripts that produce server/models and data/
```

## Regenerating the models and metrics

Only needed if you retrain. Run these from the project root (`D:\GalaxyNet`) with a Python environment that has `torch`, `torchvision`, `onnx`, `onnxruntime`, `scikit-learn` and `pandas`:

```powershell
python webapp/scripts/export_onnx.py
```

```powershell
python webapp/scripts/build_metrics.py
```

1. `export_onnx.py` exports `outputs/cnn/galaxynet_final.pt` and `outputs/mobilenetv2/galaxynet_mobilenetv2_final.pt` to `server/models/*.onnx`.
2. `build_metrics.py` evaluates both models on the full test set (31,191 images, the same cached images the notebooks used). It writes `data/metrics.json` and copies the sample galaxies into `client/public/samples`.
3. Then run `npm run calibrate -w server` in `webapp` to measure the survey framing again.

Installing `onnx` can upgrade NumPy in your main environment.
To avoid that, use a separate virtual environment, for example: `python -m venv --system-site-packages .venv-export`, then `.venv-export\Scripts\pip install onnx onnxruntime`.

## Test-set results (shown in the app)

| | GalaxyCNN | MobileNetV2 |
|---|---|---|
| Accuracy | 77.6% | 65.4% |
| Top-2 accuracy | 92.1% | 86.8% |
| Macro F1 | 0.655 | 0.579 |
| Macro ROC-AUC | 0.958 | 0.925 |
| Calibration error (ECE) | 0.72% | 1.53% |
| Parameters | 323K | 2.23M |
| CPU latency (1 image, ONNX) | 2.5 ms | 1.6 ms |

## Credits

Mission crew: Amr Ahmed (235129), Sondos Nasser (235069), Salma Mohamed (235050).
Images: Sloan Digital Sky Survey. Labels: Galaxy Zoo 2 volunteers.
