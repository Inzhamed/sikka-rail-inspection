"""Export the Ultralytics checkpoints to ONNX for the backend.

Example:
    python export_onnx.py --out ../backend/models
"""

import argparse
import shutil
from pathlib import Path

from ultralytics import YOLO

MODELS = {"rails": "weights/rails.pt", "defects": "weights/defects-yolov8n.pt"}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=Path("../backend/models"))
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--opset", type=int, default=17)
    parser.add_argument("--model", action="append", default=[], metavar="NAME=WEIGHTS", help="Export other weights")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    models = dict(item.split("=", 1) for item in args.model) if args.model else MODELS

    for name, weights in models.items():
        exported = YOLO(weights).export(format="onnx", imgsz=args.imgsz, opset=args.opset, simplify=True, dynamic=False)
        target = args.out / f"{name}.onnx"
        shutil.move(exported, target)
        print(f"{weights} -> {target} ({target.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
