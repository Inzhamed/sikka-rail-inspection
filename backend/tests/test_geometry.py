import pytest
from hypothesis import given
from hypothesis import strategies as st
from PIL import Image

from app.inference.geometry import crop_to_photo, expand, to_fractions


def photo_to_crop(box, crop, rotated):
    """The forward direction, written independently: cut the crop out, then turn it clockwise."""
    left, top, _, bottom = crop
    x1, y1, x2, y2 = box
    if rotated:
        return (bottom - y2, x1 - left, bottom - y1, x2 - left)
    return (x1 - left, y1 - top, x2 - left, y2 - top)


@st.composite
def boxes_in_crops(draw):
    width, height = draw(st.integers(64, 5000)), draw(st.integers(64, 5000))

    def interval(low, high):
        a, b = draw(st.integers(low, high - 1)), draw(st.integers(low, high - 1))
        return min(a, b), max(a, b) + 1

    (left, right), (top, bottom) = interval(0, width), interval(0, height)
    (x1, x2), (y1, y2) = interval(left, right), interval(top, bottom)
    return (width, height), (left, top, right, bottom), (x1, y1, x2, y2)


@given(case=boxes_in_crops(), rotated=st.booleans())
def test_a_box_survives_the_trip_to_the_model_and_back(case, rotated):
    size, crop, box = case
    fractions = to_fractions(crop_to_photo(photo_to_crop(box, crop, rotated), crop, rotated), size)

    assert all(0 <= value <= 1 for value in fractions)
    back = [value * length for value, length in zip(fractions, size * 2, strict=True)]
    assert back == pytest.approx(box, abs=1)


@pytest.mark.parametrize("rotated", [False, True])
def test_the_formula_matches_what_pillow_does(rotated):
    # Mark one spot in a photo, cut and turn it as the pipeline does, and find the spot again.
    photo = Image.new("L", (400, 300))
    photo.paste(255, (150, 120, 180, 130))
    crop_box = (50, 100, 350, 200)
    crop = photo.crop(crop_box)
    if rotated:
        crop = crop.transpose(Image.Transpose.ROTATE_270)

    assert crop_to_photo(crop.getbbox(), crop_box, rotated) == (150, 120, 180, 130)


def test_boxes_outside_the_photo_are_clamped():
    assert to_fractions((-5, 10, 120, 50), (100, 100)) == (0, 0.1, 1, 0.5)


@given(case=boxes_in_crops())
def test_the_rail_margin_stays_inside_the_photo(case):
    (width, height), _, box = case
    left, top, right, bottom = expand(box, (width, height))
    assert 0 <= left < right <= width
    assert 0 <= top < bottom <= height
