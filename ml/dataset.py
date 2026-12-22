"""Read the Roboflow export: file names, labels, and which frame of which source each image is."""

import re
from collections import Counter
from pathlib import Path
from typing import NamedTuple

import numpy as np

SPLITS = ("train", "valid", "test")
CLASS_NAMES = {0: "Healthy", 1: "Joint", 2: "SSquats", 3: "Squats"}

# Roboflow names files "<source>_<number>_jpg.rf.<hash>.jpg".
_FILE_NAME = re.compile(r"^(?P<source>.+?)_(?P<number>\d+)_(?:jpg|jpeg|png)\.rf\.", re.IGNORECASE)


class Frame(NamedTuple):
    split: str
    source: str
    number: int
    path: Path

    @property
    def key(self) -> str:
        return f"{self.source}_{self.number}"


def parse_name(name: str) -> tuple[str, int]:
    match = _FILE_NAME.match(name)
    if match is None:
        raise ValueError(f"Not a Roboflow file name: {name}")
    return match["source"], int(match["number"])


def list_frames(data_dir: Path, splits: tuple[str, ...] = SPLITS) -> list[Frame]:
    return [
        Frame(split, *parse_name(path.name), path)
        for split in splits
        for path in sorted((data_dir / split / "images").iterdir())
        if path.is_file()
    ]


def label_path(image_path: Path) -> Path:
    """YOLO layout: .../images/x.jpg is labelled by .../labels/x.txt."""
    return image_path.parent.parent / "labels" / f"{image_path.stem}.txt"


def load_labels(path: Path, width: int, height: int) -> tuple[np.ndarray, np.ndarray]:
    """Class ids and x1, y1, x2, y2 pixel boxes."""
    rows = [line.split() for line in path.read_text().splitlines() if line.strip()] if path.exists() else []
    if not rows:
        return np.zeros((0,), int), np.zeros((0, 4))
    data = np.array(rows, dtype=float)
    cx, cy, w, h = data[:, 1] * width, data[:, 2] * height, data[:, 3] * width, data[:, 4] * height
    return data[:, 0].astype(int), np.stack([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2], axis=1)


def count_instances(image_paths: list[Path]) -> dict[str, int]:
    counts: Counter[int] = Counter()
    for path in image_paths:
        counts.update(load_labels(label_path(path), 1, 1)[0].tolist())
    return {name: counts[class_id] for class_id, name in CLASS_NAMES.items()}
