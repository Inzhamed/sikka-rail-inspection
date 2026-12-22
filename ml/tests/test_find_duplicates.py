import numpy as np
from find_duplicates import similarity_to_augmented, similarity_upright
from PIL import Image

SIDE = 160


def rail(seed: int) -> Image.Image:
    """Vertical bands every rail shares, plus blurred marks that are unique to ``seed``."""
    rng = np.random.default_rng(seed)
    bands = 90 + 60 * np.sin(np.linspace(0, 9, SIDE))
    marks = Image.fromarray(rng.integers(0, 120, (20, 20)).astype(np.uint8)).resize((SIDE, SIDE), Image.BICUBIC)
    return Image.fromarray((bands + np.asarray(marks, dtype=float) * 0.8).clip(0, 255).astype(np.uint8))


def test_finds_a_copy_that_was_turned_and_rotated():
    photos = [rail(seed) for seed in range(4)]
    augmented = [
        rail(10),
        photos[2].transpose(Image.Transpose.ROTATE_90).rotate(11, Image.BILINEAR),
        rail(11).rotate(-7, Image.BILINEAR),
    ]
    scores = similarity_to_augmented(photos, augmented)
    assert np.unravel_index(scores.argmax(), scores.shape) == (2, 1)
    assert scores[2, 1] > 0.95
    scores[2, 1] = 0
    assert scores.max() < 0.8


def test_shared_vertical_bands_do_not_count_as_similarity():
    scores = similarity_upright([rail(0), rail(1), rail(0)])
    assert scores[0, 2] > 0.99
    assert scores[0, 1] < 0.5
