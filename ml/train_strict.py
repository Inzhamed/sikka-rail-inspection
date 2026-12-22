"""Train YOLOv8n on the strict split with the settings of the 2025 run.

The 2025 script built the network from ``yolov8n.yaml``, so it started from random weights,
and left everything else at the Ultralytics 8.3.107 defaults. Install that version to repeat
the run: later releases change the defaults and the augmentation.

Example:
    python train_strict.py --data path/to/lists/data.yaml --project path/to/runs
"""

import argparse
import json
import time
from pathlib import Path

import ultralytics
from ultralytics import YOLO

SETTINGS_2025 = {
    "epochs": 100,
    "patience": 100,
    "batch": 16,
    "imgsz": 640,
    "seed": 0,
    "workers": 2,
    "device": 0,
}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", required=True, help="data.yaml written by make_strict_split.py")
    parser.add_argument("--project", type=Path, required=True, help="Output folder, outside the repository")
    parser.add_argument("--name", default="strict-yolov8n")
    parser.add_argument("--epochs", type=int, default=SETTINGS_2025["epochs"])
    parser.add_argument("--fraction", type=float, default=1.0, help="Share of the training images, for a trial run")
    parser.add_argument("--batch", type=int, default=SETTINGS_2025["batch"])
    parser.add_argument("--workers", type=int, default=SETTINGS_2025["workers"], help="Fewer workers save memory")
    args = parser.parse_args()

    settings = SETTINGS_2025 | {"epochs": args.epochs, "batch": args.batch, "workers": args.workers}
    model = YOLO("yolov8n.yaml")
    start = time.perf_counter()
    model.train(data=args.data, project=str(args.project.resolve()), name=args.name, fraction=args.fraction, **settings)
    summary = {
        "ultralytics": ultralytics.__version__,
        "settings": settings,
        "minutes": round((time.perf_counter() - start) / 60, 1),
        "save_dir": str(model.trainer.save_dir),
    }
    (Path(model.trainer.save_dir) / "training.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
