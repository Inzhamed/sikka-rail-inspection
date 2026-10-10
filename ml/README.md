# Model card: rail defect detection

Two YOLOv8 detectors run in sequence: a **rail localiser** crops the rail out of colour photos,
then a **defect detector** looks for defects on the rail head. Both are served by the API with
ONNX Runtime on CPU (`backend/app/inference/`).

| Deployed defect model | |
|---|---|
| Architecture | YOLOv8n, 3.0M parameters, 640×640 input |
| File | `backend/models/defects.onnx` (12.3 MB, FP32) |
| Test mAP@50 / mAP@50-95 | **0.989 / 0.739** (184 held-out images) |
| Precision / recall | 0.987 / 0.971 |
| CPU latency | ~35 ms per image (Intel i5-12450H laptop, ONNX Runtime) |

## Classes

| Label | Shown as | Severity in the app | Notes |
|---|---|---|---|
| `Squats` | Squat | high | Localised rolling-contact-fatigue depression; boxes cover ~9% of the image |
| `SSquats` | Squat cluster | medium | Not defined by the dataset. Its boxes cover ~67% of the image, so the app treats it as large-area squat damage. **This is an assumption.** |
| `Joint` | Rail joint | low | Bolted joint between two rails, a point to monitor rather than a defect |
| `Healthy` | Healthy rail | — | Labelled as one box covering the whole image: an image-level tag |

Severity is a maintenance choice, not a model output; it lives in
`backend/app/defect_classes.py`, and technicians can override it per defect.

## Data

Roboflow export *rail defect detection v2* (CDTA workspace, December 2024).

- **4,412 images**: train 3,861 · validation 367 · test 184. Images are resized to 640×640
  (stretched); Roboflow added 3 augmented versions of each training image (90° rotations,
  ±15° rotation, 0.1% salt-and-pepper noise).
- Test instances: 69 Squats, 36 Squat clusters, 26 Joints, 53 Healthy.
- **All 4,412 images are grayscale**, as top-down views of the rail head.
- Each image source (filename prefix) mostly carries one class: `holes_*` are almost all Squats,
  `arz_*` are Joints and Squat clusters, `Sn_*` are mostly Healthy. A model can partly learn the
  source instead of the defect, so scores on images from other cameras will be lower.

## Evaluation protocol

- The **test split was never used** for training, checkpoint selection or tuning. Every
  preprocessing choice below was made on the **validation split**, then reported once on test.
- Scores are computed by `evaluate_backend_runner.py`: the exact ONNX runner the API uses,
  scored with Ultralytics' own AP code (`ap_per_class`, same matching as `model.val()`).
- Results are in `results/*.json` and the plots in [`docs/model/`](../docs/model).

## Every 2025 model, re-scored

The 2025 PFC compared several detectors but only on the validation split, through Ultralytics'
`val()`. Re-scoring them in 2026 showed that **the smallest model was the best one**.

| 2025 experiment | Model | Params | Val mAP50 / 50-95 (best epoch) | Test mAP50 / 50-95 (`val()`, .pt) |
|---|---|---|---|---|
| `PFC2`, 100 epochs, local GPU | **YOLOv8n** | 3.0M | 0.986 / 0.729 | **0.982 / 0.739** |
| `PFC2.1`, 50 epochs | YOLOv8x | 68M | 0.978 / 0.724 | 0.981 / 0.728 |
| `PFC2.1`, 80 epochs + augmentations | YOLOv8x | 68M | 0.982 / 0.713 | 0.978 / 0.720 |
| `PFC2.2`, 100 epochs | YOLOv8l | 43M | 0.974 / 0.709 | 0.976 / 0.712 |
| `PFC2.2`, AdamW 800 px (stopped 64/80) | YOLOv8m | 26M | 0.977 / 0.690 | 0.975 / 0.689 (at 800 px) |
| Colab, 50 epochs Adam: **shipped in 2025** (`defauts.pt`) | YOLOv8m | 25.9M | 0.971 / 0.711 | 0.966 / 0.708 |

All six runs sit within 0.016 mAP50 of each other on the test set, which suggests the dataset,
not model capacity, is the ceiling. The smallest model is the best on both metrics, and the one
shipped in 2025 was the weakest on mAP50. The 2026 deployment uses the `PFC2` YOLOv8n.
Test reports: `results/*-pt-test.json`.

An earlier ResNet-50 classifier (folders `PFC`, `PFC1.1`, seven classes, 10-fold
cross-validation) used a different dataset and task and is not comparable.

The **rail localiser** is a YOLOv8n with one `rail` class (Colab, May 2025, 30 epochs), reporting
validation mAP50 0.987 / mAP50-95 0.741 in its checkpoint. Its dataset was not available for
re-evaluation.

## Findings that changed the deployment

**1. The model only ever saw grayscale images.** Colour photos are converted to grayscale
(3-channel) before the defect model.

**2. The rail crop hurts close-ups.** The rail localiser was trained on colour side-view photos.
On top-down close-ups it crops the wrong strip, turning a correct *Squat* into
*Squat cluster + Joint*. In `auto` mode only colour images are cropped. The API also accepts
`always` and `never`.

**3. A border around the image matters.** Ultralytics' `val()` pads each 640 px image to a
672 px canvas for `.pt` models, so the 2025 validation scores were measured with a gray border
the deployed code did not add. Keeping a gray border inside the 640 canvas, chosen on the
validation split:

| Model | Border | Val mAP50 / 50-95 | Test mAP50 / 50-95 |
|---|---|---|---|
| YOLOv8m | 0 px | 0.959 / 0.643 | 0.940 / 0.671 |
| YOLOv8m | **16 px** | 0.977 / 0.704 | **0.971 / 0.726** |
| YOLOv8n | 0 px | 0.986 / 0.699 | 0.982 / 0.734 |
| YOLOv8n | **32 px** | 0.982 / 0.720 | **0.989 / 0.739** |

For the deployed YOLOv8n the border was picked with Ultralytics' fitness score
(0.1·mAP50 + 0.9·mAP50-95); for the YOLOv8m, by validation mAP50.

**4. The ONNX export is exact.** For identical inputs, PyTorch and ONNX outputs match within
0.002 px on boxes with no difference in class scores (checked on the YOLOv8m export). The backend runner reproduces Ultralytics'
own ONNX evaluation: identical mAP50 for every class, mAP50-95 within 0.001.

**5. INT8 works but was not needed.** Static INT8 quantisation of the YOLOv8m
(`quantize_onnx.py`, calibrated on 300 training images, detection head kept in FP32):

| YOLOv8m | Size | CPU / image | Test mAP50 / 50-95 |
|---|---|---|---|
| FP32 | 103.6 MB | 198 ms | 0.971 / 0.726 |
| INT8 | 37.9 MB | 100 ms | 0.970 / 0.720 |
| *YOLOv8n FP32 (deployed)* | *12.3 MB* | *35 ms* | *0.989 / 0.739* |

## Error analysis

![Confusion matrix](../docs/model/confusion-matrix.png)

- Joints and Squats are almost never confused with another class.
- 8% of Squat clusters are called Healthy: large, faint damage is the hardest case.
- Most false alarms are **extra Squat boxes** on unlabelled spots (60% of false positives).
- Squats have the lowest mAP50-95 (0.47): the model finds them but outlines them loosely.

## Limitations

- **Same-source test set**: test images come from the same cameras and sources as training.
- **Small test set**: 184 images, only 26 joints; differences under ~0.01 mAP are within noise.
- **Field photos are out of distribution.** Colour side-view photos are adapted (crop, rotate,
  grayscale) but there is no labelled field set to measure accuracy on them.
- The `SSquats` definition is an assumption (see Classes).

## Reproduce

```bash
python -m venv .venv && .venv\Scripts\activate          # Windows
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements.txt

python inspect_weights.py weights/defects-yolov8n.pt                       # training metadata
python evaluate.py --data-dir path/to/data --split test                    # Ultralytics val() + plots
python export_onnx.py --out ../backend/models                              # rails.onnx + defects.onnx
python evaluate_backend_runner.py --onnx ../backend/models/defects.onnx --data-dir path/to/data --split valid
python check_onnx_parity.py --weights weights/defects-yolov8n.pt --onnx ../backend/models/defects.onnx --images path/to/data/test/images
```

`path/to/data` is the Roboflow export with `train/`, `valid/` and `test/` folders.

## Weights

`weights/` is not in git. The PyTorch checkpoints (`defects-yolov8n.pt`, `rails.pt`,
`defects-yolov8m.pt`) and the YOLOv8m ONNX files are attached to the GitHub release.
