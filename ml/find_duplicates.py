"""Find photos that appear in more than one split of the Roboflow export.

File names do not reveal them: the same photo was uploaded under two names. Two images are
called copies when their pixels correlate above ``--threshold`` after undoing the
augmentation Roboflow applied to training images (90 degree turns and up to 15 degrees of
rotation). Subtracting each column's mean first removes the vertical bands every rail
shares, so that only the surface marks are compared.

Example:
    python find_duplicates.py --data-dir ../../PFC2/data
"""

import argparse
import json
from pathlib import Path

import numpy as np
from dataset import Frame, list_frames
from PIL import Image

LOAD_SIZE = 160
# A square this size stays free of the black corners left by a 15 degree rotation.
CROP = (16, 16, 144, 144)
COMPARE_SIZE = 48
ANGLES = range(-15, 16)


def load(path: Path) -> Image.Image:
    return Image.open(path).convert("L").resize((LOAD_SIZE, LOAD_SIZE), Image.Resampling.BILINEAR)


def centre(image: Image.Image, angle: int = 0) -> np.ndarray:
    turned = image.rotate(angle, Image.Resampling.BILINEAR) if angle else image
    small = turned.crop(CROP).resize((COMPARE_SIZE, COMPARE_SIZE), Image.Resampling.BILINEAR)
    return np.asarray(small, dtype=np.float32)


def fingerprint(images: np.ndarray) -> np.ndarray:
    """Unit vectors whose dot product is the correlation; ``images`` is (n, side, side)."""
    vectors = (images - images.mean(axis=1, keepdims=True)).reshape(len(images), -1)
    return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-6)


def similarity_to_augmented(upright: list[Image.Image], augmented: list[Image.Image]) -> np.ndarray:
    """Best correlation over every rotation, shape (upright, augmented)."""
    reference = fingerprint(np.stack([centre(image) for image in upright]))
    best = np.empty((len(upright), len(augmented)), dtype=np.float32)
    for column, image in enumerate(augmented):
        turned = np.stack([centre(image, angle) for angle in ANGLES])
        candidates = np.concatenate([np.rot90(turned, quarter, (1, 2)) for quarter in range(4)])
        best[:, column] = (reference @ fingerprint(candidates).T).max(axis=1)
    return best


def similarity_upright(images: list[Image.Image]) -> np.ndarray:
    vectors = fingerprint(np.stack([centre(image) for image in images]))
    scores = vectors @ vectors.T
    np.fill_diagonal(scores, 0)
    return scores


def copies_in_train(held_out: list[Frame], train: list[Frame], scores: np.ndarray, threshold: float) -> list[dict]:
    pairs = []
    for row, frame in enumerate(held_out):
        column = int(scores[row].argmax())
        if scores[row, column] > threshold:
            pairs.append(
                {
                    "image": frame.path.name,
                    "photo": frame.key,
                    "train_photo": train[column].key,
                    "score": round(float(scores[row, column]), 4),
                }
            )
    return pairs


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data-dir", type=Path, required=True, help="Folder containing train/, valid/ and test/")
    parser.add_argument("--threshold", type=float, default=0.95)
    parser.add_argument("--out", type=Path, default=Path("results/duplicates.json"))
    args = parser.parse_args()

    frames = list_frames(args.data_dir)
    train = [f for f in frames if f.split == "train"]
    held_out = [f for f in frames if f.split != "train"]
    images = [load(f.path) for f in held_out]
    scores = similarity_to_augmented(images, [load(f.path) for f in train])
    among = similarity_upright(images)

    report: dict = {
        "method": "correlation of 48x48 grayscale centres, column means removed, best over all augmentation rotations",
        "threshold": args.threshold,
        "copies_in_train": {},
        "next_best_score": {},
    }
    for split in ("test", "valid"):
        rows = [i for i, f in enumerate(held_out) if f.split == split]
        best = scores[rows].max(axis=1)
        report["copies_in_train"][split] = copies_in_train(
            [held_out[i] for i in rows], train, scores[rows], args.threshold
        )
        report["next_best_score"][split] = round(float(best[best <= args.threshold].max()), 4)
    report["copies_among_held_out"] = [
        {
            "photos": [f"{held_out[i].split}/{held_out[i].key}", f"{held_out[j].split}/{held_out[j].key}"],
            "images": [held_out[i].path.name, held_out[j].path.name],
            "score": round(float(among[i, j]), 4),
        }
        for i, j in np.argwhere(np.triu(among) > args.threshold)
    ]
    args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8", newline="\n")
    print({split: len(pairs) for split, pairs in report["copies_in_train"].items()}, report["next_best_score"])
    print(f"{len(report['copies_among_held_out'])} copies among validation and test images")


if __name__ == "__main__":
    main()
