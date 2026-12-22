"""Collect every number the website, the READMEs and the posts may quote into one file.

Reads the reports in ``results/`` and computes nothing new, so each entry names its source.
Quote the ``display`` strings: they are rounded once, from the five-digit scores.
Entries whose report does not exist yet are null.

Example:
    python summarize.py
"""

import argparse
import json
from pathlib import Path

METRICS = ("mAP50", "mAP50_95", "precision_at_0.25", "recall_at_0.25")


def display(row: dict) -> dict[str, str]:
    shown = {}
    for metric in METRICS:
        shown[metric] = f"{row[metric]:.3f}"
        low, high = row[f"{metric}_interval"]
        shown[f"{metric}_interval"] = f"{low:.3f} to {high:.3f}"
    return shown


def scores(report: dict, source: str, meaning: str) -> dict:
    keep = [key for metric in METRICS for key in (metric, f"{metric}_interval")]
    return {
        "source": source,
        "meaning": meaning,
        "images": report["images"],
        "instances_per_class": {name: row["instances"] for name, row in report["per_class"].items()},
        **{key: report[key] for key in keep},
        "display": display(report),
        "without_healthy": {
            **{key: report["without_healthy"][key] for key in keep},
            "display": display(report["without_healthy"]),
        },
        "per_class": report["per_class"],
        "false_alarms_on_healthy_at_0.25": report["false_alarms_on_healthy_at_0.25"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--results", type=Path, default=Path("results"))
    args = parser.parse_args()

    def read(name: str) -> dict | None:
        path = args.results / name
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def entry(name: str, meaning: str, compared: bool = False) -> dict | None:
        report = read(name)
        if report is None:
            return None
        source = f"ml/results/{name}" + ("#compared_with" if compared else "")
        return scores(report["compared_with"] if compared else report, source, meaning)

    def comparison(name: str) -> dict | None:
        report = read(name)
        return report and {"source": f"ml/results/{name}#paired_difference", **report["paired_difference"]}

    def timing(name: str) -> dict:
        return {"source": f"ml/results/{name}", "mean_ms": read(name)["cpu_ms_per_image"]["mean"]}

    duplicates, split, latency = read("duplicates.json"), read("strict-split.json"), read("latency.json")
    copies = duplicates["copies_in_train"]
    summary = {
        "generated_by": "ml/summarize.py",
        "deployed_model": "YOLOv8n trained in 2025 (backend/models/defects.onnx)",
        "test_all": entry("test-all.json", "Deployed model, original test split, nine training copies included"),
        "test_dedup": entry("test-dedup.json", "Deployed model, original test split without the nine copies"),
        "strict": entry(
            "strict-test.json",
            "A second YOLOv8n trained without the blocks of footage it is tested on. Not the deployed model",
        ),
        "strict_deployed_model_contaminated": entry(
            "strict-test.json",
            "Deployed model on the strict test photos. It was trained on frames from those blocks, so this is "
            "not a fair score; it only shows how much of the gap comes from having seen them",
            compared=True,
        ),
        "strict_minus_deployed_contaminated": comparison("strict-test.json"),
        "yolov8m_test_all": entry("test-all.json", "2025 YOLOv8m, original test split", compared=True),
        "yolov8m_test_dedup": entry("test-dedup.json", "2025 YOLOv8m, without the nine copies", compared=True),
        "yolov8m_test_all_without_border": entry(
            "yolov8m-no-border-test-all.json", "2025 YOLOv8m, original test split, no gray border"
        ),
        "yolov8n_minus_yolov8m_test_all": comparison("test-all.json"),
        "yolov8n_minus_yolov8m_test_dedup": comparison("test-dedup.json"),
        "copies": {
            "source": "ml/results/duplicates.json",
            "test_photos_also_in_training": len(copies["test"]),
            "validation_photos_also_in_training": len(copies["valid"]),
        },
        "strict_split": {"source": "ml/results/strict-split.json", **split["parts"]},
        "strict_training": read("strict-training.json"),
        "latency": {
            "scope": "Defect model only, laptop CPU (Intel i5-12450H)",
            "api_settings_one_thread": {
                "source": "ml/results/latency.json",
                **latency["ms_per_image"]["api_one_thread"],
            },
            "all_cores": {"source": "ml/results/latency.json", **latency["ms_per_image"]["all_cores"]},
            "october_2026_all_cores": {
                "yolov8n_fp32": timing("yolov8n-onnx-runner-test-border32.json"),
                "yolov8m_fp32": timing("yolov8m-onnx-runner-test-border16.json"),
                "yolov8m_int8": timing("yolov8m-int8-onnx-runner-test-border16.json"),
            },
        },
        "onnx_parity": read("onnx-parity.json"),
    }
    target = args.results / "summary.json"
    target.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8", newline="\n")
    missing = [key for key, value in summary.items() if value is None]
    print(f"Wrote {target}" + (f"; still missing: {', '.join(missing)}" if missing else ""))


if __name__ == "__main__":
    main()
