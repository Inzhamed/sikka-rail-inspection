"""Score the backend's ONNX runner on a YOLO-format split.

This measures exactly what the API serves: our own pre- and post-processing on ONNX
Runtime, with the metric definitions in ``metrics.py``. ``--intervals`` adds 95% intervals
from resampling the images; ``--compare`` scores a second model on the same resamples and
reports whether the difference is larger than the uncertainty.

Examples:
    python evaluate_backend_runner.py --onnx ../backend/models/defects.onnx --data-dir ../../PFC2/data
    python evaluate_backend_runner.py --onnx ../backend/models/defects.onnx --data-dir ../../PFC2/data \
        --exclude results/duplicates.json --intervals --name yolov8n-onnx-runner-test-dedup-border32 \
        --compare weights/defects-yolov8m.onnx --compare-border 16
    python evaluate_backend_runner.py --onnx strict.onnx --list strict/test.txt --intervals
"""

import argparse
import json
import sys
import time
from collections import Counter
from pathlib import Path

import numpy as np
from dataset import label_path, load_labels
from metrics import (
    HEALTHY,
    IOU_THRESHOLDS,
    NONE,
    ImageResult,
    bootstrap_weights,
    box_iou,
    interval,
    match_predictions,
    pair_up,
    score,
)
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.inference.yolo_onnx import YoloOnnx  # noqa: E402

# What the API uses (backend/app/config.py: defect_confidence, nms_iou).
SERVED_CONFIDENCE = 0.25
SERVED_NMS_IOU = 0.45

# Enough digits that a reader can round to three without rounding twice.
DIGITS = 5


def read_exclusions(path: Path | None, split: str) -> set[str]:
    """File names to skip: a plain list, or the output of find_duplicates.py."""
    if path is None:
        return set()
    if path.suffix == ".json":
        return {pair["image"] for pair in json.loads(path.read_text(encoding="utf-8"))["copies_in_train"][split]}
    return {Path(line.strip()).name for line in path.read_text(encoding="utf-8").splitlines() if line.strip()}


def select_images(args: argparse.Namespace) -> list[Path]:
    if args.list:
        images = [Path(line) for line in args.list.read_text(encoding="utf-8").splitlines() if line.strip()]
    else:
        images = sorted(p for p in (args.data_dir / args.split / "images").iterdir() if p.is_file())
    excluded = read_exclusions(args.exclude, args.split)
    unknown = excluded - {p.name for p in images}
    if unknown:
        raise SystemExit(f"{len(unknown)} excluded files are not in this set, for example {sorted(unknown)[0]}")
    return [p for p in images if p.name not in excluded]


def run_model(runner: YoloOnnx, images: list[Path], resize: str, border: int) -> tuple[list[ImageResult], np.ndarray]:
    results, timings = [], []
    for image_path in images:
        image = Image.open(image_path).convert("RGB")
        true_cls, true_boxes = load_labels(label_path(image_path), *image.size)

        def detect(conf: float, iou: float, max_det: int, image: Image.Image = image):
            found = runner.predict(image, conf=conf, iou=iou, resize=resize, border=border, max_det=max_det)
            classes = np.array([d.class_id for d in found], dtype=int)
            return classes, np.array([d.confidence for d in found]), np.array([d.box for d in found]).reshape(-1, 4)

        # Average precision needs the whole precision-recall curve, hence the very low threshold.
        start = time.perf_counter()
        pred_cls, conf, boxes = detect(0.001, 0.7, 300)
        timings.append((time.perf_counter() - start) * 1000)
        served_cls, _, served_boxes = detect(SERVED_CONFIDENCE, SERVED_NMS_IOU, 100)
        served_iou = box_iou(true_boxes, served_boxes)

        results.append(
            ImageResult(
                tp=match_predictions(pred_cls, true_cls, box_iou(true_boxes, boxes)),
                conf=conf,
                pred_cls=pred_cls,
                true_cls=true_cls,
                served_tp=match_predictions(served_cls, true_cls, served_iou, IOU_THRESHOLDS[:1])[:, 0],
                served_cls=served_cls,
                pairs=pair_up(true_cls, served_cls, served_iou),
            )
        )
    return results, np.array(timings)


def healthy_false_alarms(results: list[ImageResult], names: dict[int, str]) -> dict[str, int]:
    """Images labelled Healthy only, and how many of them get any other box when served."""
    healthy = [r for r in results if len(r.true_cls) and all(names[int(c)] == HEALTHY for c in r.true_cls)]
    flagged = sum(any(names[int(c)] != HEALTHY for c in r.served_cls) for r in healthy)
    return {"healthy_images": len(healthy), "flagged": flagged}


def confusion(results: list[ImageResult], names: dict[int, str]) -> dict[str, dict[str, int]]:
    """Counts of true class (or "no label") against predicted class (or "missed") when served."""
    counts = Counter(pair for r in results for pair in r.pairs)
    return {
        names.get(t, "no label"): {names.get(p, "missed"): counts[t, p] for p in [*sorted(names), NONE] if counts[t, p]}
        for t in [*sorted(names), NONE]
    }


def build_report(
    results: list[ImageResult], names: dict[int, str], weights: np.ndarray | None
) -> tuple[dict, dict[str, np.ndarray]]:
    point = score(results, names, np.ones((1, len(results))))
    samples = score(results, names, weights) if weights is not None else {}

    def scope(name: str) -> dict:
        row = {}
        for metric in ("mAP50", "mAP50_95"):
            row[metric] = round(float(point[f"{name}/{metric}"][0]), DIGITS)
            if samples:
                row[f"{metric}_interval"] = interval(samples[f"{name}/{metric}"])
        for metric in ("precision", "recall"):
            row[f"{metric}_at_0.25"] = round(float(point[f"{name}/{metric}"][0]), DIGITS)
            if samples:
                row[f"{metric}_at_0.25_interval"] = interval(samples[f"{name}/{metric}"])
        return row

    labelled = np.concatenate([r.true_cls for r in results])
    per_class = {}
    for class_id in sorted(names):
        instances = int(np.count_nonzero(labelled == class_id))
        if instances:
            per_class[names[class_id]] = {"instances": instances, **scope(names[class_id])}
    report = {**scope("all")}
    if "without_healthy/mAP50" in point:
        report["without_healthy"] = scope("without_healthy")
    report["per_class"] = per_class
    report["false_alarms_on_healthy_at_0.25"] = healthy_false_alarms(results, names)
    report["confusion_at_0.25"] = confusion(results, names)
    return report, samples


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--onnx", required=True)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--data-dir", type=Path, help="Folder containing train/, valid/ and test/")
    source.add_argument("--list", type=Path, help="Text file with one image path per line")
    parser.add_argument("--split", default="test")
    parser.add_argument("--exclude", type=Path, help="duplicates.json, or a text file of image names to skip")
    parser.add_argument("--resize", default="stretch", choices=["stretch", "letterbox"])
    parser.add_argument("--border", type=int, default=32, help="Gray padding (px) kept around the image")
    parser.add_argument("--intervals", action="store_true", help="Add 95%% bootstrap intervals")
    parser.add_argument("--resamples", type=int, default=2000)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--compare", help="Second ONNX model, scored on the same images and resamples")
    parser.add_argument("--compare-border", type=int, default=16)
    parser.add_argument("--note", help="Free text stored in the report, for example a caveat")
    parser.add_argument("--name", help="Report file name without extension")
    parser.add_argument("--out", type=Path, default=Path("results"))
    args = parser.parse_args()

    images = select_images(args)
    weights = bootstrap_weights(len(images), args.resamples, args.seed) if args.intervals or args.compare else None

    def evaluate(onnx: str, border: int) -> tuple[dict, dict[str, np.ndarray]]:
        runner = YoloOnnx(Path(onnx))
        results, timings = run_model(runner, images, args.resize, border)
        report, samples = build_report(results, runner.names, weights)
        header = {"onnx": Path(onnx).name, "border_px": border, "images": len(images)}
        timing = {"mean": round(float(timings.mean()), 1), "p95": round(float(np.percentile(timings, 95)), 1)}
        return header | report | {"cpu_ms_per_image": timing}, samples

    report, samples = evaluate(args.onnx, args.border)
    report = {
        "runner": "backend ONNX Runtime (CPU)",
        "set": args.list.stem if args.list else args.split,
        "excluded_images": len(read_exclusions(args.exclude, args.split)),
        "resize": args.resize,
        **({"note": args.note} if args.note else {}),
        **report,
    }
    if weights is not None:
        report["bootstrap"] = {"unit": "image", "resamples": args.resamples, "seed": args.seed, "interval": "95%"}

    if args.compare:
        other, other_samples = evaluate(args.compare, args.compare_border)
        difference = {}
        for scope in ("all", "without_healthy"):
            for metric in ("mAP50", "mAP50_95"):
                own = report if scope == "all" else report[scope]
                theirs = other if scope == "all" else other[scope]
                bounds = interval(samples[f"{scope}/{metric}"] - other_samples[f"{scope}/{metric}"])
                difference[f"{scope}/{metric}"] = {
                    "difference": round(own[metric] - theirs[metric], DIGITS),
                    "interval": bounds,
                    "larger_than_uncertainty": bounds[0] > 0 or bounds[1] < 0,
                }
        report["compared_with"] = other
        report["paired_difference"] = difference

    args.out.mkdir(parents=True, exist_ok=True)
    default_name = f"{Path(args.onnx).stem}-backend-runner-{report['set']}-border{args.border}"
    target = args.out / f"{args.name or default_name}.json"
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
