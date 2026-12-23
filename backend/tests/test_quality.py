"""Good photos pass, and copies altered until the model fails do not. The limits are explained in ml/README.md."""

import io

import numpy as np
import pytest
from PIL import Image, ImageEnhance, ImageFilter

from app.inference.pipeline import upright_grayscale
from app.inference.quality import find_problems
from app.samples import SAMPLES_DIR

CLOSEUPS = ["squats-1", "squats-2", "ssquats-1", "ssquats-2", "joint-1", "joint-2", "healthy-1"]


def noisy(photo: Image.Image, strength: float = 20) -> Image.Image:
    grain = np.random.default_rng(0).normal(0, strength, (photo.height, photo.width, 1))
    return Image.fromarray(np.clip(np.asarray(photo, dtype=float) + grain, 0, 255).astype(np.uint8))


def blurred(photo: Image.Image) -> Image.Image:
    return photo.filter(ImageFilter.GaussianBlur(photo.width / 110))


def brightness(photo: Image.Image, factor: float) -> Image.Image:
    return ImageEnhance.Brightness(photo).enhance(factor)


def compressed(photo: Image.Image) -> Image.Image:
    file = io.BytesIO()
    photo.save(file, "JPEG", quality=85)
    return Image.open(file).convert("RGB")


def problems(photo: Image.Image) -> list[str]:
    return find_problems(upright_grayscale(photo)[0])


@pytest.fixture(params=CLOSEUPS)
def photo(request) -> Image.Image:
    return Image.open(SAMPLES_DIR / f"{request.param}.jpg").convert("RGB")


def test_a_good_photo_has_no_problem(photo):
    assert problems(photo) == []
    assert problems(photo.transpose(Image.Transpose.ROTATE_90)) == []
    assert problems(compressed(photo)) == []


def test_a_change_that_does_no_harm_is_not_reported(photo):
    assert problems(noisy(photo, 4)) == []
    assert problems(brightness(photo, 0.4)) == []


def test_each_problem_is_recognised(photo):
    assert problems(noisy(photo)) == ["noisy"]
    assert problems(compressed(blurred(photo))) == ["blurred"]
    assert problems(brightness(photo, 0.2)) == ["dark"]
    assert "overexposed" in problems(brightness(photo, 2.8))


def test_grain_that_disappears_at_the_size_the_model_sees_does_no_harm():
    photo = Image.open(SAMPLES_DIR / "squats-1.jpg").convert("RGB").resize((2400, 2400), Image.Resampling.BICUBIC)
    assert problems(noisy(photo)) == []


@pytest.mark.parametrize("level, expected", [(0, ["dark"]), (120, []), (255, ["overexposed"])])
def test_a_plain_picture_has_no_focus_to_judge(level, expected):
    assert problems(Image.new("RGB", (640, 640), (level,) * 3)) == expected
