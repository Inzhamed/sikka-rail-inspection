"""Teach the defect model to say whether it is looking at a rail surface at all.

The defect model only knows rail surfaces, so it answers with one of its classes for any picture.
This fits one linear check on the features the network already computes (the mean of its deepest
layer) and writes it into the ONNX file as a second output, ``rail_surface``: above 0 is a rail
surface that fills the view. The network itself is not changed, and the script proves it.

Good views: close-ups of the training split, and rail crops of trackside photos.
Bad views: the same trackside photos uncropped, the ballast next to the rail, and other pictures.

Close-ups and trackside photos are also shown darker, brighter, blurred and tilted, because a photo
taken at dusk is still a photo of a rail.

Neighbouring video frames look alike, so the reported numbers come from leaving out one whole
video, or one sixth of the other pictures, at a time. The shipped check is then fitted on all of them.

Example (the pictures stay on this computer):
    python fit_rail_check.py --closeups ../../PFC2/data --trackside ../../PFC/dataset \
        --other C:/Windows/Web docs/screenshots
"""

import argparse
import json
import random
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import TensorProto, helper, numpy_helper
from PIL import Image, ImageEnhance, ImageFilter

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.inference.geometry import expand  # noqa: E402
from app.inference.pipeline import upright_grayscale  # noqa: E402
from app.inference.yolo_onnx import RAIL_SURFACE, YoloOnnx, decode_predictions  # noqa: E402

DEEPEST_LAYER = "/model.9/cv2/act/Mul_output_0"
BORDER, RAIL_CONFIDENCE, DEFECT_CONFIDENCE, NMS_IOU = 32, 0.30, 0.25, 0.45
RIDGE = 0.1
FOLDS = 6
# How much of the frame the rail fills in the simulated medium-distance photos.
SHARES = (0.3, 0.45, 0.6, 0.8)
TRACKSIDE = ("wide", "wide altered", "medium")
PICTURES = (".jpg", ".jpeg", ".png")


@dataclass
class View:
    features: np.ndarray
    has_finding: bool


@dataclass
class Photo:
    kind: str  # closeup, one of TRACKSIDE, ballast, other, or other part
    group: str  # what is left out together: a video, or a fold of the other pictures
    whole: View
    crop: View | None


class Reader:
    def __init__(self, defects: bytes, rails: Path, names: Path) -> None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(defects, options, providers=["CPUExecutionProvider"])
        self.rails = YoloOnnx(rails, threads=2)
        self.defects = YoloOnnx(names, threads=2)  # for its resizing and class names

    def view(self, image: Image.Image) -> View:
        upright, _ = upright_grayscale(image)
        tensor, transform = self.defects._preprocess(upright, "stretch", BORDER)
        raw, layer = self.session.run(["output0", DEEPEST_LAYER], {self.defects.input_name: tensor})
        found = decode_predictions(raw[0], transform, upright.size, self.defects.names, DEFECT_CONFIDENCE, NMS_IOU, 100)
        return View(layer[0].mean(axis=(1, 2)), bool(found))

    def rail(self, image: Image.Image) -> tuple[float, float, float, float] | None:
        found = self.rails.predict(image, conf=RAIL_CONFIDENCE, iou=NMS_IOU, max_det=5)
        return max(found, key=lambda d: d.confidence).box if found else None

    def photo(self, kind: str, group: str, image: Image.Image) -> Photo:
        box = None if kind == "closeup" else self.rail(image)
        return Photo(kind, group, self.view(image), self.view(image.crop(expand(box, image.size))) if box else None)

    def closeup(self, path: Path, rng: random.Random) -> list[Photo]:
        image = load(path)
        return [self.photo("closeup", "closeups", picture) for picture in (image, altered(image, rng, tilt=True))]

    def trackside(self, path: Path, video: str, simulate: bool, rng: random.Random) -> list[Photo]:
        """One frame, the ballast on its left, and the frame cut closer around the rail."""
        image = load(path)
        photos = [self.photo("wide", video, image), self.photo("wide altered", video, altered(image, rng))]
        if not simulate:
            return photos
        photos.append(self.photo("ballast", video, image.crop((0, 0, int(image.width * 0.38), image.height))))
        if box := self.rail(image):
            for share in SHARES:
                width = (box[2] - box[0]) / share
                height = min(image.height, width * 1.2)
                left = min(max(0, (box[0] + box[2] - width) / 2), image.width - width)
                top = (image.height - height) / 2
                closer = image.crop((int(left), int(top), int(left + width), int(top + height)))
                photos.append(self.photo("medium", video, closer))
        return photos

    def other(self, path: Path, group: str, rng: random.Random) -> list[Photo]:
        """The whole picture, and random parts of it to learn from."""
        image = load(path)
        photos = [self.photo("other", group, image)]
        for _ in range(3):
            side = [int(length * rng.uniform(0.3, 0.7)) for length in image.size]
            left, top = (rng.randint(0, length - part) for length, part in zip(image.size, side, strict=True))
            photos.append(self.photo("other part", group, image.crop((left, top, left + side[0], top + side[1]))))
        return photos


def load(path: Path) -> Image.Image:
    image = Image.open(path).convert("RGB")
    image.thumbnail((1600, 1600))
    return image


def altered(image: Image.Image, rng: random.Random, tilt: bool = False) -> Image.Image:
    """The same scene in other light and from a less steady hand."""
    if tilt:
        image = image.rotate(rng.choice((0, 90, 180, 270)) + rng.uniform(-15, 15), fillcolor=(114, 114, 114))
    image = image.filter(ImageFilter.GaussianBlur(image.width * rng.uniform(0, 1 / 300)))
    return ImageEnhance.Brightness(image).enhance(rng.uniform(0.3, 1.8))


def fit(photos: list[Photo]) -> tuple[np.ndarray, float]:
    """Ridge regression, with both sides weighing the same: returns weights and bias on the raw features."""
    good = [p.whole for p in photos if p.kind == "closeup"]
    good += [p.crop for p in photos if p.kind in TRACKSIDE and p.crop]
    bad = [v for p in photos if p.kind in ("ballast", "other", "other part") for v in (p.whole, p.crop) if v]
    bad += [p.whole for p in photos if p.kind in TRACKSIDE]
    x = np.array([v.features for v in good + bad], dtype=np.float64)
    y = np.r_[np.ones(len(good)), -np.ones(len(bad))]
    weight = np.r_[np.full(len(good), 0.5 / len(good)), np.full(len(bad), 0.5 / len(bad))]

    mean, spread = x.mean(axis=0), x.std(axis=0) + 1e-3
    z = (x - mean) / spread
    middle, target = weight @ z, weight @ y
    z = z - middle
    weighted = (z * weight[:, None]).T
    solution = np.linalg.solve(weighted @ z + RIDGE * np.eye(z.shape[1]), weighted @ (y - target))
    weights = solution / spread
    return weights, float(target - solution @ middle - weights @ mean)


def decide(photo: Photo, check: tuple[np.ndarray, float]) -> tuple[str, bool]:
    """What automatic mode does with a photo: which view it uses, and whether that gives a finding."""
    weights, bias = check
    if photo.whole.features @ weights + bias > 0:
        return "whole", photo.whole.has_finding
    if photo.crop and photo.crop.features @ weights + bias > 0:
        return "crop", photo.crop.has_finding
    return "refused", False


def leave_one_out(photos: list[Photo]) -> dict:
    counts: dict[str, Counter] = defaultdict(Counter)
    for group in sorted({p.group for p in photos if p.kind != "closeup"}):
        check = fit([p for p in photos if p.group != group])
        for photo in (p for p in photos if p.group == group and p.kind != "other part"):
            used, has_finding = decide(photo, check)
            before = photo.crop or photo.whole
            counts[photo.kind].update(
                {"photos": 1, used: 1, "finding": has_finding, "finding_before": before.has_finding}
            )
    keys = ("photos", "whole", "crop", "refused", "finding", "finding_before")
    return {kind: {key: count[key] for key in keys} for kind, count in counts.items()}


def with_features(model: onnx.ModelProto) -> bytes:
    copy = onnx.ModelProto()
    copy.CopyFrom(model)
    copy.graph.output.append(helper.make_tensor_value_info(DEEPEST_LAYER, TensorProto.FLOAT, None))
    return copy.SerializeToString()


def without_check(model: onnx.ModelProto) -> onnx.ModelProto:
    """Undo an earlier run, so that the script can be repeated on its own output."""
    graph = model.graph
    for items in (graph.node, graph.initializer, graph.output):
        for item in [i for i in items if i.name.startswith(RAIL_SURFACE)]:
            items.remove(item)
    return model


def add_check(model: onnx.ModelProto, weights: np.ndarray, bias: float) -> None:
    graph, name = model.graph, RAIL_SURFACE
    graph.initializer.extend(
        [
            numpy_helper.from_array(weights.astype(np.float32)[:, None], f"{name}_weights"),
            numpy_helper.from_array(np.array([bias], dtype=np.float32), f"{name}_bias"),
        ]
    )
    graph.node.extend(
        [
            helper.make_node("ReduceMean", [DEEPEST_LAYER], [f"{name}_mean"], f"{name}_mean", axes=[2, 3], keepdims=0),
            helper.make_node("MatMul", [f"{name}_mean", f"{name}_weights"], [f"{name}_sum"], f"{name}_sum"),
            helper.make_node("Add", [f"{name}_sum", f"{name}_bias"], [name], f"{name}_add"),
        ]
    )
    graph.output.append(helper.make_tensor_value_info(name, TensorProto.FLOAT, [1, 1]))
    onnx.checker.check_model(model)


def largest_change(before: bytes, after: bytes, runner: YoloOnnx, images: list[Path]) -> float:
    """Between the detections of the two files. It must be 0: the check only reads from the network."""
    old, new = (ort.InferenceSession(m, providers=["CPUExecutionProvider"]) for m in (before, after))
    change = 0.0
    for path in images:
        tensor, _ = runner._preprocess(upright_grayscale(load(path))[0], "stretch", BORDER)
        feed = {runner.input_name: tensor}
        change = max(change, float(np.abs(old.run(["output0"], feed)[0] - new.run(["output0"], feed)[0]).max()))
    return change


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--models", type=Path, default=Path("../backend/models"))
    parser.add_argument("--closeups", type=Path, required=True)
    parser.add_argument("--trackside", type=Path, required=True)
    parser.add_argument("--other", type=Path, nargs="+", required=True)
    parser.add_argument("--out", type=Path, default=Path("results/rail-check.json"))
    args = parser.parse_args()

    target = args.models / "defects.onnx"
    model = without_check(onnx.load(target))
    original = model.SerializeToString()
    reader, rng = Reader(with_features(model), args.models / "rails.onnx", target), random.Random(0)

    closeups = rng.sample(sorted((args.closeups / "train/images").iterdir()), 500)
    frames = sorted({p.name: p for p in args.trackside.rglob("*.JPEG")}.values(), key=lambda p: p.name)
    videos: dict[str, list[Path]] = defaultdict(list)
    for path in frames:
        videos[path.name.split(".")[0]].append(path)
    others = [p for folder in args.other for p in sorted(folder.rglob("*")) if p.suffix.lower() in PICTURES]

    with ThreadPoolExecutor(5) as pool:
        jobs = [pool.submit(reader.closeup, path, random.Random(i)) for i, path in enumerate(closeups)]
        for video, paths in videos.items():
            for index, path in enumerate(rng.sample(paths, min(60, len(paths)))):
                jobs.append(pool.submit(reader.trackside, path, f"video {video}", index < 14, random.Random(index)))
        for index, path in enumerate(others):
            jobs.append(pool.submit(reader.other, path, f"other {index % FOLDS}", random.Random(index)))
        photos = [photo for job in jobs for photo in job.result()]

    held_out = leave_one_out(photos)
    weights, bias = fit(photos)
    add_check(model, weights, bias)
    final = model.SerializeToString()
    change = largest_change(original, final, reader.defects, closeups[:20])
    if change != 0:
        raise SystemExit(f"The detections changed by {change}, so nothing was written")
    target.write_bytes(final)

    report = {
        "fitted_on": Counter(p.kind for p in photos),
        "videos": len(videos),
        "held_out": held_out,
        "largest_change_in_detections": change,
    }
    args.out.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
