# Model card: Sikka rail defect detection

Two YOLOv8 detectors run in sequence: a **rail localiser** crops the rail out of colour photos,
then a **defect detector** looks for defects on the rail head. The API serves both with ONNX
Runtime on CPU (`backend/app/inference/`). This page is about the defect detector.

| | Original test split, copies removed | Strict split |
|---|---|---|
| Question | How does the deployed model do on photos like its training photos? | Does the same recipe hold on stretches of footage it never saw? |
| Model scored | The deployed YOLOv8n | A second YOLOv8n, trained in 2026 for this test only |
| Test photos | 175 | 171 |
| mAP50 | **0.988** (0.976 to 0.994) | **0.970** (0.942 to 0.988) |
| mAP50-95 | **0.738** (0.712 to 0.767) | **0.691** (0.660 to 0.728) |
| mAP50-95 without the Healthy class | 0.654 (0.623 to 0.694) | 0.594 (0.555 to 0.641) |
| Precision at the served threshold (0.25) | 0.960 (0.927 to 0.989) | 0.921 (0.881 to 0.960) |
| Recall at the served threshold (0.25) | 0.971 (0.943 to 0.994) | 0.959 (0.930 to 0.988) |

Ranges are 95% intervals from resampling the test photos 2,000 times. Every number is in
[`results/summary.json`](results/summary.json) with its source file.

![Scores per class with intervals](../docs/model/scores.png)

**What the first column means.** Nine of the 184 original test photos are also in the training set
under another file name, so they are left out. With them the deployed model scores 0.989 / 0.738,
which means the copies barely moved the average. The remaining photos still come from the same
recordings as the training photos, often with neighbouring frame numbers.

**What the second column means.** Whole blocks of 25 consecutive frame numbers were held out, together
with every block that shares a copied photo with them and a margin of 5 numbers on each side. The
model was then trained from scratch with the 2025 settings. The score is lower, mostly for squat
clusters (mAP50-95 of 0.640 against 0.841).

**Where the gap comes from.** The deployed model was trained on frames from those blocks, and on exact
copies of 12 of the photos, so its score on the strict test photos is contaminated and is not a
result to quote as accuracy. It is still informative: it gets 0.970 / 0.692, the same as the model
that never saw them (difference in mAP50: -0.001, interval -0.014 to 0.013). So the strict photos are
harder, and having seen neighbouring frames gave no advantage this test can detect.

**What neither column proves.** Both tests use the same three image sources and the same cameras.
Neither says how the model does on another camera, another railway, colour field photos or rare
defects, and neither makes it fit for safety decisions. A test that holds out a whole source would be
the natural next step, but source and class are entangled here (see [Data](#data)): removing a source
removes whole classes, so the result would mean nothing.

| Deployed defect model | |
|---|---|
| Architecture | YOLOv8n, 3.0M parameters, 640×640 input, trained in April 2025 |
| File | `backend/models/defects.onnx` (12.3 MB, FP32) |
| CPU time per photo, API settings (one thread) | 99 ms median (Intel i5-12450H laptop, ONNX Runtime) |
| CPU time per photo, all cores | 38 ms median (35 ms mean when first measured in October 2026) |

## Classes

| Label | Shown as | Severity in the app | Notes |
|---|---|---|---|
| `Squats` | Squat | high | Localised rolling-contact-fatigue depression; boxes cover ~9% of the image |
| `SSquats` | Squat cluster | medium | Not defined by the dataset. Its boxes cover ~67% of the image, so the app treats it as large-area squat damage. **This is an assumption.** |
| `Joint` | Rail joint | low | Bolted joint between two rails, a point to monitor rather than a defect |
| `Healthy` | Healthy rail | none | Labelled as one box covering the whole image: an image-level tag |

Severity is a maintenance choice, not a model output; it lives in
`backend/app/defect_classes.py`, and technicians can override it per defect.

## Data

Roboflow export *rail defect detection v2* (CDTA workspace, December 2024).

- **4,412 images**: train 3,861, validation 367, test 184. Images are resized to 640×640
  (stretched). Roboflow added 3 augmented versions of each training photo (90° rotations,
  ±15° rotation, 0.1% salt-and-pepper noise). Validation and test photos are not augmented.
- Test instances: 69 Squats, 36 Squat clusters, 26 Joints, 53 Healthy.
- **All 4,412 images are grayscale**, as top-down views of the rail head.
- **Copies across splits.** `find_duplicates.py` found 9 test photos and 13 validation photos that are
  also in training under another name (for example test `Sn_43` is training `holes_1014`). Copies
  correlate above 0.99 and the next best pair is at 0.91, so there is no grey zone. Five more
  pairs repeat a photo among the validation and test photos. The list is in `results/duplicates.json`.
- **Source and class are entangled.** The file name gives one of three sources: `holes_*` are almost
  all Squats, `arz_*` are Joints and Squat clusters, `Sn_*` are mostly Healthy. A model can partly
  learn the source instead of the defect, so expect lower scores on images from other cameras.

## Evaluation protocol

- The choice of model and every preprocessing choice below were made on the **validation split**,
  then confirmed on test. The test split was not used for training on purpose, but nine of its photos
  were in training as copies.
- `evaluate_backend_runner.py` scores the exact ONNX runner the API uses. Average precision needs all
  boxes above 0.001 confidence. Precision and recall are counted at the API's own settings
  (confidence 0.25, NMS overlap 0.45), over all boxes, at IoU 0.5.
- The AP formula lives in `metrics.py`, because Ultralytics has changed its own more than once. For
  the same predictions of the deployed model, 8.3.107 gives 0.989 / 0.752, 8.4.253 gives
  0.991 / 0.738 and `metrics.py` gives 0.989 / 0.738. Only compare scores computed with the same formula.
- Intervals resample whole photos. Photos from one recording resemble each other, so the true
  uncertainty is somewhat larger.

**The strict split** (`make_strict_split.py`, metadata in `results/strict-split.json`): 171 test, 81
validation and 2,667 training images. 1,493 images were dropped because they belong to a held-out
block or its margin, or repeat a photo. Held-out photos are unaugmented and come from the original validation and test
folders; the validation and test photos outside the held-out blocks joined the training set. The
script chooses blocks by image and class counts only, and checks by pixels that no photo appears
in two parts. Two limits: the strict model learned from fewer images than the deployed one (2,667
against 3,861), and the 32 px border was chosen earlier on validation photos, some of which are now
strict test photos.

**Training the strict model**: `train_strict.py`, Ultralytics 8.3.107 as in 2025, YOLOv8n from random
weights, 100 epochs, batch 16, 640 px, seed 0. It took 63.5 minutes on an RTX 4060 Laptop GPU. The
only setting changed was one data-loading worker instead of two, to save memory.

## Every 2025 model, re-scored

The 2025 project compared several detectors on the validation split. The smallest one, YOLOv8n,
already ranked **first on validation** there, but a larger YOLOv8m was shipped. Re-scoring all of them
on the test split in 2026 confirmed the ranking, so the 2026 deployment uses the YOLOv8n.

| 2025 experiment | Model | Params | Val mAP50 / 50-95 (best epoch) | Test mAP50 / 50-95 (`val()`, .pt) |
|---|---|---|---|---|
| `PFC2`, 100 epochs, local GPU | **YOLOv8n** | 3.0M | 0.986 / 0.729 | **0.982 / 0.739** |
| `PFC2.1`, 50 epochs | YOLOv8x | 68M | 0.978 / 0.724 | 0.981 / 0.728 |
| `PFC2.1`, 80 epochs + augmentations | YOLOv8x | 68M | 0.982 / 0.713 | 0.978 / 0.720 |
| `PFC2.2`, 100 epochs | YOLOv8l | 43M | 0.974 / 0.709 | 0.976 / 0.712 |
| `PFC2.2`, AdamW 800 px (stopped 64/80) | YOLOv8m | 26M | 0.977 / 0.690 | 0.975 / 0.689 (at 800 px) |
| Colab, 50 epochs Adam: **shipped in 2025** (`defauts.pt`) | YOLOv8m | 25.9M | 0.971 / 0.711 | 0.966 / 0.708 |

The validation column comes from the 2025 training logs, which used the older AP formula, so read each
column on its own. The test column includes the nine copies, for every model.

All six runs sit within 0.016 mAP50 of each other on the test set, which suggests that the dataset is
the ceiling, not the size of the model. Test reports: `results/*-pt-test.json`.

**YOLOv8n against the YOLOv8m shipped in 2025**, both through the API's runner with the border that
suits each (32 px and 16 px), on the same photos:

| | YOLOv8n (deployed) | YOLOv8m, FP32 | Difference and 95% interval |
|---|---|---|---|
| mAP50, 175 photos | 0.988 | 0.973 | 0.014 (0.002 to 0.033): larger than the uncertainty |
| mAP50-95, 175 photos | 0.738 | 0.730 | 0.008 (-0.015 to 0.032): not distinguishable |
| mAP50, all 184 photos | 0.989 | 0.970 | 0.018 (0.003 to 0.036): larger than the uncertainty |
| mAP50-95, all 184 photos | 0.738 | 0.726 | 0.013 (-0.011 to 0.036): not distinguishable |
| CPU time per photo, all cores | 35 ms | 198 ms | |

The intervals come from a paired bootstrap: both models are scored on the same resampled photos.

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
*Squat cluster + Joint*. In `auto` mode a photo that already looks like a rail surface is used whole
(see finding 6). The API also accepts `always` and `never`.

**3. A border around the image matters.** Ultralytics' `val()` pads each 640 px image to a
672 px canvas for `.pt` models, so the 2025 validation scores were measured with a gray border
the deployed code did not add. Keeping a gray border inside the 640 canvas, chosen on the
validation split (test scores on all 184 photos):

| Model | Border | Val mAP50 / 50-95 | Test mAP50 / 50-95 |
|---|---|---|---|
| YOLOv8m | 0 px | 0.959 / 0.643 | 0.940 / 0.671 |
| YOLOv8m | **16 px** | 0.977 / 0.704 | **0.970 / 0.726** |
| YOLOv8n | 0 px | 0.986 / 0.699 | 0.982 / 0.734 |
| YOLOv8n | **32 px** | 0.982 / 0.720 | **0.989 / 0.738** |

For the deployed YOLOv8n the border was picked with Ultralytics' fitness score
(0.1 × mAP50 + 0.9 × mAP50-95); for the YOLOv8m, by validation mAP50.

**4. The ONNX export is exact.** For the deployed YOLOv8n and identical inputs (the 184 test photos),
PyTorch and ONNX outputs differ by at most 0.0011 px on boxes and 0.0000034 on class scores.
Final boxes at confidence 0.25, matched with those of Ultralytics, which resizes in its own way:

| | 184 test photos | 60 random non-square crops |
|---|---|---|
| Boxes found by the original | 188 | 51 |
| Images with a different number of boxes | 0 | 5 |
| Different class | 0 | 1 |
| Largest confidence gap | 0.00071 | 0.42 |
| Lowest overlap (IoU) of a matched pair | 0.92 | 0.002 |

On whole photos the two agree. On the crops they do not always: Ultralytics pads such images less
than we do, which is the likely reason, and a crop can cut a defect in half. Run
`check_onnx_parity.py` to repeat this; the report is `results/onnx-parity.json`.

**5. INT8 is a separate experiment, not deployed.** Static INT8 quantisation of the YOLOv8m
(`quantize_onnx.py`, calibrated on 300 training images, detection head kept in FP32) halves its time
for a small loss. The YOLOv8n in FP32 is still smaller and faster. Test scores on all 184 photos,
all cores:

| Model | Size | CPU time per photo | Test mAP50 / 50-95 |
|---|---|---|---|
| YOLOv8m FP32 | 103.6 MB | 198 ms | 0.970 / 0.726 |
| YOLOv8m INT8 | 37.9 MB | 100 ms | 0.970 / 0.720 |
| YOLOv8n FP32 (deployed) | 12.3 MB | 35 ms | 0.989 / 0.738 |

**6. The model has to know when it is not looking at a rail.** It names one of its classes in any
picture, and colour close-ups used to go through the rail crop, which hid damage. `fit_rail_check.py`
fits a linear check on the mean of the network's deepest layer and stores it in `defects.onnx` as a
second output. The detections stay identical, bit for bit.

The verdicts of the whole app in automatic mode, on the 184 test photos and altered copies of them
(`evaluate_app.py`, `results/app-verdicts.json`):

| Copy | Right before | Right now | Damaged rails called healthy, before and now |
|---|---|---|---|
| Original | 183 | 183 | 0, 0 |
| Slight colour cast | 142 | **183** | 16, **0** |
| Dark | 180 | 180 | 0, 0 |
| Overexposed | 161 | 161 | 8, 8 |
| Quarter turn | 179 | 177 | 1, 1 |
| Noisy | 133 | 131 | 0, 0 |
| Very blurred | 75 | 75 | 0, 0 |

The colour cast is synthetic. Noise is the weak point: 44 of 79 undamaged photos get a damage box.

How the check treats what it has not seen, leaving out one whole video or one sixth of the other
pictures at a time (`results/rail-check.json`):

| Pictures | Count | With a finding before | With a finding now | Refused |
|---|---|---|---|---|
| No rail: wallpapers, screenshots, street photos | 42 | 21 | **2** | 37 |
| The ballast beside the rail | 84 | 63 | **11** | 73 |
| Trackside photos of a rail | 360 | 358 | 357 | 1 |
| The same, cut to a medium distance | 336 | 289 | 262 | 33 |

The trackside photos are frames of six videos from the 2025 classifier dataset. Their labels use other
classes, so they show whether a rail is recognised, not whether the damage is right. The number of
pictures without a rail is small. The design was chosen while looking at these same pictures, so
expect somewhat worse on new ones.

**7. A poor photo needs a warning.** Nothing in the result shows that the photo was poor.
`backend/app/inference/quality.py` measures grain, sharpness, the brightest part and plain white areas in
the view the defect model saw. The verdicts and the warnings on the same 184 photos
(`results/app-verdicts.json`):

| Copy | Wrong verdicts | Of these, with a warning | Photos with a warning |
|---|---|---|---|
| Original | 1 | 0 | 0 |
| Dark | 4 | 0 | 0 |
| Strongly compressed | 4 | 1 | 17 |
| Slightly blurred | 11 | 10 | 142 |
| Very blurred | 109 | 96 | 163 |
| Very dark | 153 | 153 | 184 |
| Overexposed | 23 | 21 | 177 |
| Very overexposed | 52 | 52 | 182 |
| Noisy | 53 | 52 | 181 |

The limits were chosen on training and validation photos, where about 0.1% of 1,654 good photos would get
a warning. The last step, the sharpness limit from 0.30 to 0.31, was made on the eight sample photos, and
seven of them are test photos. The altered copies are synthetic, so real poor photos may give other
numbers. A tilted photo gets no warning: 8 of 184 are wrong at 15 degrees.

## Error analysis

![Confusion matrices at the served threshold](../docs/model/confusion-matrix.png)

Counts at the settings the API serves. The bottom row holds extra boxes where nothing is labelled.

- **Squats have the lowest mAP50-95** (0.465 and 0.498): the model finds them but outlines them loosely.
- **Most false alarms are extra Squat boxes** on spots nobody labelled: 6 of 7 on the first set, 7 of 11
  on the strict set.
- **Squat clusters are the least stable class.** Large, faint damage is hard: on the strict set the
  retrained model calls 2 of 35 Healthy and misses 1.
- Joints are found every time in both tests, with loose boxes. There are only 26 and 35 of them.
- No Healthy photo in the first set got a damage box. One of 49 did in the strict set.

## Limitations

- **Same sources everywhere.** Both tests use the cameras and sources of the training photos.
- **Small test sets**: 175 and 171 photos, with 26 and 35 joints. The intervals above show how much
  that matters.
- **Field photos are out of distribution.** Colour side-view photos are adapted (crop, rotate,
  grayscale) but there is no field set labelled with these classes to measure accuracy on them.
- The `SSquats` definition is an assumption (see Classes).

## Reproduce

```bash
python -m venv .venv && .venv\Scripts\activate          # Windows
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu126
pip install -r requirements.txt

python find_duplicates.py --data-dir path/to/data                          # results/duplicates.json
python evaluate_backend_runner.py --onnx ../backend/models/defects.onnx --data-dir path/to/data \
    --exclude results/duplicates.json --compare weights/defects-yolov8m.onnx --name test-dedup
python measure_latency.py --onnx ../backend/models/defects.onnx --images path/to/data/test/images
python check_onnx_parity.py --weights weights/defects-yolov8n.pt --onnx ../backend/models/defects.onnx \
    --images path/to/data/test/images
python summarize.py && python plot_results.py                              # summary.json and figures
python export_onnx.py --out ../backend/models                              # rails.onnx + defects.onnx
python fit_rail_check.py --closeups path/to/data --trackside path/to/frames --other path/to/pictures
python evaluate_app.py --data path/to/data                                 # results/app-verdicts.json
pytest tests
```

The strict test. Work on a copy of the dataset, because Ultralytics writes cache files next to the
labels, and train in a separate environment with `ultralytics==8.3.107` to match 2025:

```bash
python make_strict_split.py --data-dir path/to/copy --lists-dir path/to/lists
python train_strict.py --data path/to/lists/data.yaml --project path/to/runs
python export_onnx.py --out path/to/onnx --model defects-strict=path/to/runs/strict-yolov8n/weights/best.pt
python evaluate_backend_runner.py --onnx path/to/onnx/defects-strict.onnx --list path/to/lists/test.txt \
    --compare ../backend/models/defects.onnx --compare-border 32 --name strict-test
```

`path/to/data` is the Roboflow export with `train/`, `valid/` and `test/` folders.

## Weights

`weights/` is not in git. The PyTorch checkpoints (`defects-yolov8n.pt`, `rails.pt`,
`defects-yolov8m.pt`) and the YOLOv8m ONNX files are attached to the GitHub release. The strict-split model
(`strict-yolov8n.pt`) exists only for the test above and is not deployed.
