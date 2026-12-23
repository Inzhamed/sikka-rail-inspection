"""Score what the app answers, rail step included, on the test photos and on altered copies of them.

``evaluate_backend_runner.py`` scores the boxes of the defect model alone. This one scores the verdict
a person reads (damage, joint, healthy or nothing found) in automatic mode, and shows how much of it
survives a colour camera, a dark photo or a shaky hand. It also counts how many of the wrong answers
come with a warning about the photo.

Example:
    python evaluate_app.py --data ../../PFC2/data
"""

import argparse
import io
import json
import sys
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.defect_classes import verdict_for  # noqa: E402
from app.inference.pipeline import InspectionPipeline  # noqa: E402
from app.inference.yolo_onnx import YoloOnnx  # noqa: E402
from dataset import CLASS_NAMES, label_path, load_labels  # noqa: E402

SETTINGS = SimpleNamespace(rail_confidence=0.30, defect_confidence=0.25, defect_border_px=32, nms_iou=0.45)


def tinted(image: Image.Image) -> Image.Image:
    """8% more red and less blue: the slight cast of an ordinary colour camera."""
    gray = np.asarray(ImageOps.grayscale(image), dtype=float)[..., None]
    return Image.fromarray(np.clip(gray * np.array([1.08, 1, 0.92]), 0, 255).astype(np.uint8))


def noisy(image: Image.Image) -> Image.Image:
    noise = np.random.default_rng(0).normal(0, 20, (image.height, image.width, 1))
    return Image.fromarray(np.clip(np.asarray(image, dtype=float) + noise, 0, 255).astype(np.uint8))


def compressed(image: Image.Image) -> Image.Image:
    file = io.BytesIO()
    image.save(file, "JPEG", quality=15)
    return Image.open(file).convert("RGB")


ALTERATIONS: dict[str, Callable[[Image.Image], Image.Image]] = {
    "original": lambda image: image,
    "slight colour cast": tinted,
    "quarter turn": lambda image: image.transpose(Image.Transpose.ROTATE_90),
    "tilted 15 degrees": lambda image: image.rotate(15, fillcolor=(114, 114, 114)),
    "slightly blurred": lambda image: image.filter(ImageFilter.GaussianBlur(image.width / 320)),
    "very blurred": lambda image: image.filter(ImageFilter.GaussianBlur(image.width / 110)),
    "dark": lambda image: ImageEnhance.Brightness(image).enhance(0.4),
    "very dark": lambda image: ImageEnhance.Brightness(image).enhance(0.2),
    "overexposed": lambda image: ImageEnhance.Brightness(image).enhance(1.8),
    "very overexposed": lambda image: ImageEnhance.Brightness(image).enhance(2.2),
    "noisy": noisy,
    "strongly compressed": compressed,
}


def expected_verdict(path: Path) -> str:
    classes = load_labels(label_path(path), 1, 1)[0].tolist()
    return verdict_for([{"label": CLASS_NAMES[c], "confidence": 1.0} for c in classes])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--models", type=Path, default=Path("../backend/models"))
    parser.add_argument("--out", type=Path, default=Path("results/app-verdicts.json"))
    args = parser.parse_args()

    rails, defects = (YoloOnnx(args.models / f"{name}.onnx", threads=2) for name in ("rails", "defects"))
    pipeline = InspectionPipeline(rails, defects, SETTINGS)
    paths = sorted((args.data / "test/images").iterdir())
    photos = [Image.open(path).convert("RGB") for path in paths]
    truth = [expected_verdict(path) for path in paths]

    def answer(photo: Image.Image, alter: Callable[[Image.Image], Image.Image]) -> tuple[str, str, bool]:
        result = pipeline.analyze(alter(photo))
        found = [{"label": d.label, "confidence": d.confidence} for d in result.detections]
        return verdict_for(found), result.rail_detection, bool(result.photo_problems)

    report = {}
    with ThreadPoolExecutor(5) as pool:
        for name, alter in ALTERATIONS.items():
            answers = list(pool.map(lambda photo, alter=alter: answer(photo, alter), photos))
            pairs = Counter((right, given) for right, (given, *_) in zip(truth, answers, strict=True))
            damaged = sum(count for (right, _), count in pairs.items() if right == "damage")
            report[name] = {
                "photos": len(photos),
                "right": sum(count for (right, given), count in pairs.items() if right == given),
                "damaged": damaged,
                "damage_found": pairs["damage", "damage"],
                "damage_called_healthy": pairs["damage", "healthy"],
                "false_damage": sum(c for (right, given), c in pairs.items() if given == "damage" != right),
                "not_recognised_as_rail": sum(used == "no_rail" for _, used, _ in answers),
                "warned": sum(warned for *_, warned in answers),
                "wrong_and_warned": sum(
                    warned and given != right for right, (given, _, warned) in zip(truth, answers, strict=True)
                ),
            }
            print(f"{name:22}", *(f"{key} {value}" for key, value in report[name].items()), sep="  ", flush=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
