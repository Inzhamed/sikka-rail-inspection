"""Say when a photo is too poor to trust what the model finds in it.

A grainy photo makes the model see damage that is not there. A blurred, very dark or overexposed one hides
damage. The photo is measured at the size the defect model sees it, because a problem that disappears when
the photo is made smaller does no harm. The limits sit between good photos and copies that were altered
until the model failed: see ml/README.md and docs/adr/0013.
"""

from typing import Literal, NamedTuple

import numpy as np
from PIL import Image

PhotoProblem = Literal["noisy", "blurred", "dark", "overexposed"]

SIDE = 640
BLOCK = 32
# Standard deviation of the grain, in gray levels. Good photos stay under 1.
MAX_NOISE = 7.0
# A step of 2 pixels compared with one of 8, across the sharpest edges. 0.25 is a perfectly smooth ramp.
MIN_SHARPNESS = 0.31
# Fainter edges than this, in gray levels, say nothing about the focus.
MIN_EDGE = 6.0
# Only 2% of the photo is brighter than this gray level.
MIN_BRIGHTEST = 65.0
# Share of the photo that is plain white, with nothing left to see. A polished rail reaches 0.2 on its own.
MAX_WHITE = 0.3


class Measures(NamedTuple):
    noise: float
    sharpness: float | None
    brightest: float
    white: float


def find_problems(picture: Image.Image) -> list[PhotoProblem]:
    """What is wrong with a view of the rail, given upright as the defect model gets it."""
    noise, sharpness, brightest, white = measure(picture)
    problems: list[PhotoProblem] = []
    if noise > MAX_NOISE:
        problems.append("noisy")
    # Grain looks sharp, so the two never come together.
    if sharpness is not None and sharpness < MIN_SHARPNESS:
        problems.append("blurred")
    if brightest < MIN_BRIGHTEST:
        problems.append("dark")
    if white > MAX_WHITE:
        problems.append("overexposed")
    return problems


def measure(picture: Image.Image) -> Measures:
    # The view is gray, so one channel has everything.
    small = picture.getchannel(0).resize((SIDE, SIDE), Image.Resampling.BILINEAR)
    gray = np.asarray(small, dtype=np.float32)
    return Measures(_noise(gray), _sharpness(gray), float(np.percentile(gray, 98)), _white(gray))


def _noise(gray: np.ndarray) -> float:
    """Immerkaer's estimate in every block, then a low percentile: grain is everywhere, texture is not."""
    rows = gray[:-2] - 2 * gray[1:-1] + gray[2:]
    grain = np.abs(rows[:, :-2] - 2 * rows[:, 1:-1] + rows[:, 2:])
    levels = _block_means(grain) * float(np.sqrt(np.pi / 2)) / 6
    brightness = _block_means(gray[1:-1, 1:-1])
    # Grain is cut off where the photo is black or white.
    usable = (brightness > 12) & (brightness < 235)
    return float(np.percentile(levels[usable] if usable.sum() >= 20 else levels, 20))


def _block_means(values: np.ndarray) -> np.ndarray:
    count = values.shape[0] // BLOCK
    blocks = values[: count * BLOCK, : count * BLOCK].reshape(count, BLOCK, count, BLOCK)
    return blocks.mean(axis=(1, 3)).ravel()


def _sharpness(gray: np.ndarray) -> float | None:
    """Measured across the rail, whose edges are the sharpest lines of the photo. None without any edge."""
    rows = gray[::2, 8:-8]

    def strongest_steps(length: int) -> float:
        steps = np.abs(rows[:, length:] - rows[:, :-length])
        return float(np.partition(steps, -8, axis=1)[:, -8:].mean())

    edge = strongest_steps(8)
    return strongest_steps(2) / edge if edge >= MIN_EDGE else None


def _white(gray: np.ndarray) -> float:
    """Counts a pixel only when its corners are white too, so that bright grain does not add up."""
    corners = np.minimum(np.minimum(gray[:-2, :-2], gray[2:, 2:]), np.minimum(gray[:-2, 2:], gray[2:, :-2]))
    return float((np.minimum(corners, gray[1:-1, 1:-1]) >= 254).mean())
