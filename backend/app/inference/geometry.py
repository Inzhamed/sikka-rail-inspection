"""Conversions between the picture the defect model sees and the photo people see.

A rail crop is cut out of the photo and, when it is wider than tall, turned 90 degrees
clockwise before the model runs. These functions undo both steps.
"""

PixelBox = tuple[float, float, float, float]  # x1, y1, x2, y2
FractionBox = tuple[float, float, float, float]  # the same, as fractions of the photo


def crop_to_photo(box: PixelBox, crop: PixelBox, rotated: bool) -> PixelBox:
    """Move a box from the (possibly rotated) crop back to photo pixels."""
    x1, y1, x2, y2 = box
    left, top, _, bottom = crop
    if rotated:
        return (left + y1, bottom - x2, left + y2, bottom - x1)
    return (left + x1, top + y1, left + x2, top + y2)


def to_fractions(box: PixelBox, size: tuple[int, int]) -> FractionBox:
    x1, y1, x2, y2 = box
    width, height = size
    return (_fraction(x1, width), _fraction(y1, height), _fraction(x2, width), _fraction(y2, height))


def _fraction(value: float, length: int) -> float:
    # Five decimals is well under a tenth of a pixel on any stored photo.
    return round(min(1.0, max(0.0, value / length)), 5)


def expand(box: PixelBox, size: tuple[int, int]) -> tuple[int, int, int, int]:
    """Add a small margin around the detected rail, in whole pixels inside the photo."""
    x1, y1, x2, y2 = box
    margin = max(6.0, 0.02 * max(x2 - x1, y2 - y1))
    width, height = size
    return (
        int(max(0, x1 - margin)),
        int(max(0, y1 - margin)),
        int(min(width, x2 + margin)),
        int(min(height, y2 + margin)),
    )
