"""Print the training metadata Ultralytics stores inside a .pt checkpoint."""

import argparse

import torch

TRAIN_KEYS = [
    "model",
    "data",
    "epochs",
    "patience",
    "batch",
    "imgsz",
    "optimizer",
    "lr0",
    "lrf",
    "cos_lr",
    "close_mosaic",
    "mosaic",
    "mixup",
    "degrees",
    "fliplr",
    "flipud",
    "hsv_h",
    "hsv_s",
    "hsv_v",
    "scale",
    "translate",
    "name",
    "pretrained",
    "seed",
]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("weights", nargs="+")
    args = parser.parse_args()

    for path in args.weights:
        checkpoint = torch.load(path, map_location="cpu", weights_only=False)
        model = checkpoint["model"]
        train_args = checkpoint.get("train_args", {})
        print(f"===== {path}")
        print(f"date: {checkpoint.get('date')} | ultralytics: {checkpoint.get('version')}")
        print(f"classes: {model.names}")
        print(f"parameters: {sum(p.numel() for p in model.parameters()) / 1e6:.1f}M")
        print(f"best epoch: {checkpoint.get('epoch')} | best fitness: {checkpoint.get('best_fitness')}")
        print("train args:", {key: train_args.get(key) for key in TRAIN_KEYS})
        metrics = checkpoint.get("train_metrics") or {}
        print("final train metrics:", {k: round(v, 4) if isinstance(v, float) else v for k, v in metrics.items()})


if __name__ == "__main__":
    main()
