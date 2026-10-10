"""Pick demo sample images from a labelled split and save them (plus model outputs) for the frontend.

Only images whose predicted classes match their labels are picked, so each sample
illustrates its class. Example:
    python scripts/make_samples.py --images ../../PFC2/data/test --out ../frontend/public/samples \
        --extra "../../field/IMG_1.jpg=Field photo (colour)"
"""

import argparse
import json
import random
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import get_settings  # noqa: E402
from app.defect_classes import CLASS_INFO  # noqa: E402
from app.inference.pipeline import InspectionPipeline  # noqa: E402

NAMES = ["Healthy", "Joint", "SSquats", "Squats"]
WANTED = {"Squats": 2, "SSquats": 2, "Joint": 2, "Healthy": 1}
HINTS = {
    "Squats": "Test set · labelled Squat",
    "SSquats": "Test set · labelled Squat cluster",
    "Joint": "Test set · labelled Rail joint",
    "Healthy": "Test set · labelled Healthy",
}


def save_jpeg(image: Image.Image, path: Path, max_side: int = 900) -> None:
    image = image.convert("RGB")
    image.thumbnail((max_side, max_side))
    image.save(path, "JPEG", quality=85, optimize=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--images", type=Path, required=True, help="Split folder with images/ and labels/")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--extra", action="append", default=[], help="path=title for extra (unlabelled) samples")
    args = parser.parse_args()

    pipeline = InspectionPipeline.from_settings(get_settings())
    (args.out / "results").mkdir(parents=True, exist_ok=True)
    manifest, counts = [], dict.fromkeys(WANTED, 0)

    paths = sorted((args.images / "images").iterdir())
    random.Random(3).shuffle(paths)
    for path in paths:
        labels = (args.images / "labels" / f"{path.stem}.txt").read_text().split("\n")
        truth = {NAMES[int(line.split()[0])] for line in labels if line.strip()}
        if len(truth) != 1:
            continue
        label = truth.pop()
        if counts[label] >= WANTED[label]:
            continue
        result = pipeline.analyze(Image.open(path))
        predicted = {d.label for d in result.detections}
        if predicted != {label}:
            continue
        counts[label] += 1
        name = f"{label.lower()}-{counts[label]}.jpg"
        save_jpeg(Image.open(path), args.out / name)
        save_jpeg(result.annotated, args.out / "results" / name)
        manifest.append({"file": name, "title": CLASS_INFO[label]["display"], "hint": HINTS[label]})
        if counts == WANTED:
            break

    for extra in args.extra:
        source, title = extra.split("=", 1)
        result = pipeline.analyze(Image.open(source))
        name = f"field-{len([m for m in manifest if m['file'].startswith('field')]) + 1}.jpg"
        save_jpeg(Image.open(source), args.out / name)
        save_jpeg(result.annotated, args.out / "results" / name)
        found = ", ".join(sorted({d.label for d in result.detections})) or "nothing"
        manifest.append({"file": name, "title": title, "hint": f"Colour side view · model finds: {found}"})

    order = {"squats": 0, "ssquats": 1, "joint": 2, "healthy": 3, "field": 4}
    manifest.sort(key=lambda m: (order[m["file"].split("-")[0]], m["file"]))
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))
    print("picked", counts)


if __name__ == "__main__":
    main()
