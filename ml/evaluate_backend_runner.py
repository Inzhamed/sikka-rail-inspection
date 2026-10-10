"""Score the backend's ONNX runner on a YOLO-format split with Ultralytics' metric code.

This measures exactly what the API serves (our own pre/post-processing on ONNX
Runtime), using the same AP computation as ``model.val()``.

Example:
    python evaluate_backend_runner.py --onnx ../backend/models/defects.onnx --data-dir ../../PFC2/data
"""

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image
from ultralytics.utils.metrics import ap_per_class, box_iou

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.inference.yolo_onnx import YoloOnnx  # noqa: E402

IOU_THRESHOLDS = np.linspace(0.5, 0.95, 10)


def load_labels(path: Path, width: int, height: int) -> tuple[np.ndarray, np.ndarray]:
    rows = [line.split() for line in path.read_text().splitlines() if line.strip()] if path.exists() else []
    if not rows:
        return np.zeros((0,), int), np.zeros((0, 4))
    data = np.array(rows, dtype=float)
    cx, cy, w, h = data[:, 1] * width, data[:, 2] * height, data[:, 3] * width, data[:, 4] * height
    return data[:, 0].astype(int), np.stack([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], axis=1)


def match_predictions(pred_cls: np.ndarray, true_cls: np.ndarray, iou: np.ndarray) -> np.ndarray:
    """Same greedy matching as Ultralytics' BaseValidator.match_predictions."""
    correct = np.zeros((len(pred_cls), len(IOU_THRESHOLDS)), dtype=bool)
    iou = iou * (true_cls[:, None] == pred_cls)
    for i, threshold in enumerate(IOU_THRESHOLDS):
        matches = np.array(np.nonzero(iou >= threshold)).T
        if matches.shape[0]:
            if matches.shape[0] > 1:
                matches = matches[iou[matches[:, 0], matches[:, 1]].argsort()[::-1]]
                matches = matches[np.unique(matches[:, 1], return_index=True)[1]]
                matches = matches[np.unique(matches[:, 0], return_index=True)[1]]
            correct[matches[:, 1].astype(int), i] = True
    return correct


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--onnx", required=True)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--split", default="test")
    parser.add_argument("--resize", default="stretch", choices=["stretch", "letterbox"])
    parser.add_argument("--border", type=int, default=32, help="Gray padding (px) kept around the image")
    parser.add_argument("--out", type=Path, default=Path("results"))
    args = parser.parse_args()

    import torch  # only needed to hand tensors to box_iou

    runner = YoloOnnx(Path(args.onnx))
    image_dir = args.data_dir / args.split / "images"
    label_dir = args.data_dir / args.split / "labels"
    stats = {"tp": [], "conf": [], "pred_cls": [], "target_cls": []}
    timings = []

    for image_path in sorted(p for p in image_dir.iterdir() if p.is_file()):
        image = Image.open(image_path).convert("RGB")
        true_cls, true_boxes = load_labels(label_dir / f"{image_path.stem}.txt", *image.size)

        start = time.perf_counter()
        detections = runner.predict(image, conf=0.001, iou=0.7, resize=args.resize, border=args.border, max_det=300)
        timings.append((time.perf_counter() - start) * 1000)

        pred_cls = np.array([d.class_id for d in detections], dtype=int)
        pred_conf = np.array([d.confidence for d in detections])
        pred_boxes = np.array([d.box for d in detections]).reshape(-1, 4)
        if len(pred_cls) and len(true_cls):
            iou = box_iou(torch.tensor(true_boxes), torch.tensor(pred_boxes)).numpy()
            tp = match_predictions(pred_cls, true_cls, iou)
        else:
            tp = np.zeros((len(pred_cls), len(IOU_THRESHOLDS)), dtype=bool)

        stats["tp"].append(tp)
        stats["conf"].append(pred_conf)
        stats["pred_cls"].append(pred_cls)
        stats["target_cls"].append(true_cls)

    merged = {k: np.concatenate(v, 0) for k, v in stats.items()}
    _, _, precision, recall, _, ap, classes, *_ = ap_per_class(
        merged["tp"], merged["conf"], merged["pred_cls"], merged["target_cls"], names=runner.names
    )
    per_class = {
        runner.names[int(c)]: {
            "precision": round(float(precision[i]), 4),
            "recall": round(float(recall[i]), 4),
            "mAP50": round(float(ap[i, 0]), 4),
            "mAP50_95": round(float(ap[i].mean()), 4),
        }
        for i, c in enumerate(classes)
    }
    report = {
        "runner": "backend ONNX Runtime (CPU)",
        "onnx": args.onnx,
        "split": args.split,
        "resize": args.resize,
        "border_px": args.border,
        "images": len(timings),
        "precision": round(float(precision.mean()), 4),
        "recall": round(float(recall.mean()), 4),
        "mAP50": round(float(ap[:, 0].mean()), 4),
        "mAP50_95": round(float(ap.mean()), 4),
        "per_class": per_class,
        "cpu_ms_per_image": {
            "mean": round(float(np.mean(timings)), 1),
            "p95": round(float(np.percentile(timings, 95)), 1),
        },
    }
    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out / f"{Path(args.onnx).stem}-backend-runner-{args.split}-border{args.border}.json"
    target.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
