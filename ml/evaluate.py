"""Evaluate a YOLO detector on a dataset split and write a metrics report.

Example:
    python evaluate.py --weights weights/defects-yolov8n.pt --data-dir ../../PFC2/data --split test
"""

import argparse
import json
from pathlib import Path

import yaml
from ultralytics import YOLO


def write_dataset_yaml(data_dir: Path, names: dict[int, str], target: Path) -> Path:
    config = {
        "path": str(data_dir.resolve()),
        "train": "train/images",
        "val": "valid/images",
        "test": "test/images",
        "names": names,
    }
    target.write_text(yaml.safe_dump(config, sort_keys=False), encoding="utf-8")
    return target


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--weights", default="weights/defects-yolov8n.pt")
    parser.add_argument("--data-dir", type=Path, required=True, help="Folder containing train/, valid/ and test/")
    parser.add_argument("--split", default="test", choices=["train", "val", "test"])
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--device", default="0")
    parser.add_argument("--out", type=Path, default=Path("results"))
    args = parser.parse_args()

    model = YOLO(args.weights)
    run_name = f"{Path(args.weights).stem}-{Path(args.weights).suffix.lstrip('.')}-{args.split}"
    args.out.mkdir(parents=True, exist_ok=True)
    data_yaml = write_dataset_yaml(args.data_dir, model.names, args.out / "dataset.yaml")

    metrics = model.val(
        data=str(data_yaml),
        split=args.split,
        imgsz=args.imgsz,
        batch=16,
        device=args.device,
        plots=True,
        project=str(args.out.resolve()),
        name=run_name,
        exist_ok=True,
    )

    box = metrics.box
    per_class = {
        model.names[int(class_id)]: {
            "precision": round(float(box.p[i]), 4),
            "recall": round(float(box.r[i]), 4),
            "mAP50": round(float(box.ap50[i]), 4),
            "mAP50_95": round(float(box.ap[i]), 4),
        }
        for i, class_id in enumerate(box.ap_class_index)
    }
    split_dir = {"val": "valid"}.get(args.split, args.split)
    image_count = sum(1 for p in (args.data_dir / split_dir / "images").iterdir() if p.is_file())

    # "Healthy" is labelled as one box covering the whole image (an image-level tag),
    # which is trivially easy to localise and inflates the averages. Report the
    # defect classes on their own as well.
    defect_rows = [row for name, row in per_class.items() if name != "Healthy"]
    defects_only = (
        {
            key: round(sum(row[key] for row in defect_rows) / len(defect_rows), 4)
            for key in ("precision", "recall", "mAP50", "mAP50_95")
        }
        if defect_rows and len(defect_rows) < len(per_class)
        else None
    )

    report = {
        "weights": Path(args.weights).name,
        "split": args.split,
        "images": image_count,
        "precision": round(float(box.mp), 4),
        "recall": round(float(box.mr), 4),
        "mAP50": round(float(box.map50), 4),
        "mAP50_95": round(float(box.map), 4),
        "defect_classes_only": defects_only,
        "per_class": per_class,
        "speed_ms_per_image": {k: round(v, 2) for k, v in metrics.speed.items()},
    }
    report_path = args.out / f"{run_name}.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    print(f"Saved report to {report_path} and plots to {args.out / run_name}")


if __name__ == "__main__":
    main()
