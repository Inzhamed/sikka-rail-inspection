"""Check that the backend's ONNX runner reproduces the original PyTorch checkpoint.

Two checks. "network": the same input tensor goes through both files and the raw outputs
are compared, which tests the export. "detections": final boxes from
``backend/app/inference/yolo_onnx.py`` are matched against ``ultralytics.YOLO(...).predict``,
which also tests our resizing and box decoding; small differences are expected there because
Ultralytics pads non-square images less than we do. Whole photos and random non-square crops of
them are reported apart: the photos are what the model is used on, the crops exercise the
letterbox maths.

Example:
    python check_onnx_parity.py --weights weights/defects-yolov8n.pt --onnx ../backend/models/defects.onnx \
        --images ../../PFC2/data/test/images
"""

import argparse
import json
import random
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from ultralytics import YOLO

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.inference.yolo_onnx import YoloOnnx  # noqa: E402


def iou(a: np.ndarray, b: np.ndarray) -> float:
    inter_w = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    inter_h = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = inter_w * inter_h
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def random_crop(image: Image.Image, rng: random.Random) -> Image.Image:
    width, height = image.size
    crop_w, crop_h = rng.randint(width // 4, width), rng.randint(height // 4, height)
    left, top = rng.randint(0, width - crop_w), rng.randint(0, height - crop_h)
    return image.crop((left, top, left + crop_w, top + crop_h))


def network_difference(weights: str, runner: YoloOnnx, images: list[Image.Image], border: int) -> dict:
    """Largest gap between the raw outputs, over every candidate box of every image."""
    network = YOLO(weights).model.float().fuse().eval()
    box_gap, score_gap = 0.0, 0.0
    for image in images:
        tensor, _ = runner._preprocess(image, "stretch", border)
        exported = runner.session.run(None, {runner.input_name: tensor})[0]
        with torch.no_grad():
            original = network(torch.from_numpy(tensor))
        original = (original[0] if isinstance(original, (list, tuple)) else original).numpy()
        gap = np.abs(original - exported)[0]
        box_gap, score_gap = max(box_gap, float(gap[:4].max())), max(score_gap, float(gap[4:].max()))
    return {"images": len(images), "max_box_gap_px": round(box_gap, 5), "max_score_gap": round(score_gap, 7)}


def detection_difference(
    reference: YOLO, candidate: YoloOnnx, images: list[Image.Image], conf: float, iou_threshold: float
) -> dict:
    """Match each box of the original with the closest one of ours, whatever its class."""
    ious, gaps = [], []
    count_mismatch, class_mismatch, total, unmatched = 0, 0, 0, 0
    for image in images:
        ref = reference.predict(image, conf=conf, iou=iou_threshold, imgsz=640, verbose=False)[0].boxes
        ref_boxes, ref_cls, ref_conf = ref.xyxy.cpu().numpy(), ref.cls.cpu().numpy().astype(int), ref.conf.cpu().numpy()
        ours = candidate.predict(image, conf=conf, iou=iou_threshold, resize="letterbox")
        total += len(ref_boxes)
        count_mismatch += int(len(ours) != len(ref_boxes))

        unused = list(range(len(ours)))
        for box, cls, score in zip(ref_boxes, ref_cls, ref_conf, strict=True):
            if not unused:
                unmatched += 1
                continue
            best = max(unused, key=lambda j: iou(box, np.array(ours[j].box)))
            unused.remove(best)
            ious.append(iou(box, np.array(ours[best].box)))
            gaps.append(abs(float(score) - ours[best].confidence))
            class_mismatch += int(ours[best].class_id != cls)
    return {
        "images": len(images),
        "original_detections": total,
        "images_with_a_different_count": count_mismatch,
        "original_detections_without_a_match": unmatched,
        "class_mismatches": class_mismatch,
        "matched_box_iou": {"mean": round(float(np.mean(ious)), 4), "min": round(float(np.min(ious)), 4)},
        "confidence_gap": {"mean": round(float(np.mean(gaps)), 5), "max": round(float(np.max(gaps)), 5)},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--weights", required=True)
    parser.add_argument("--onnx", required=True)
    parser.add_argument("--images", type=Path, required=True)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--iou", type=float, default=0.45)
    parser.add_argument("--crops", type=int, default=60, help="Extra random non-square crops to test")
    parser.add_argument("--border", type=int, default=32, help="Border used for the network check")
    parser.add_argument("--out", type=Path, default=Path("results/onnx-parity.json"))
    args = parser.parse_args()

    reference = YOLO(args.weights)
    candidate = YoloOnnx(Path(args.onnx))
    rng = random.Random(0)

    paths = sorted(p for p in args.images.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png"})
    photos = [Image.open(p).convert("RGB") for p in paths]
    crops = [random_crop(image, rng) for image in rng.sample(photos, min(args.crops, len(photos)))]

    report = {
        "weights": Path(args.weights).name,
        "onnx": Path(args.onnx).name,
        "network": network_difference(args.weights, candidate, photos, args.border),
        "detections": {
            "confidence_threshold": args.conf,
            "photos": detection_difference(reference, candidate, photos, args.conf, args.iou),
            "random_crops": detection_difference(reference, candidate, crops, args.conf, args.iou),
        },
    }
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
