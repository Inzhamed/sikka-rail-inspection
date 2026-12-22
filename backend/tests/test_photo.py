import io

import pytest
from hypothesis import given
from hypothesis import strategies as st
from PIL import Image

from app.inference.photo import WORKING_SIDE, BadPhotoSize, NotAnImage, PhotoError, read_photo
from tests.conftest import image_bytes

ORIENTATION = 0x0112


def read(data: bytes) -> Image.Image:
    return read_photo(io.BytesIO(data))


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_supported_formats_become_rgb(fmt):
    photo = read(image_bytes((200, 100), fmt))
    assert (photo.mode, photo.size) == ("RGB", (200, 100))


@pytest.mark.parametrize(
    ("fmt", "mode"), [("PNG", "RGBA"), ("PNG", "P"), ("PNG", "1"), ("PNG", "I;16"), ("PNG", "LA"), ("JPEG", "CMYK")]
)
def test_unusual_colour_modes_are_converted(fmt, mode):
    source = "L" if mode == "I;16" else mode
    data = io.BytesIO()
    picture = Image.new("RGB", (80, 80), (128, 120, 110)).convert(source)
    if mode == "I;16":
        picture = picture.convert("I").convert("I;16")
    picture.save(data, format=fmt)
    assert read(data.getvalue()).mode == "RGB"


@pytest.mark.parametrize(("orientation", "corner"), [(1, "top left"), (3, "bottom right"), (6, "top right")])
@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_phone_photos_are_turned_upright(orientation, corner, fmt):
    # White, with a black block in the top left corner of the stored pixels.
    picture = Image.new("RGB", (200, 100), "white")
    picture.paste("black", (0, 0, 50, 50))
    exif = Image.Exif()
    exif[ORIENTATION] = orientation
    data = io.BytesIO()
    picture.save(data, format=fmt, exif=exif)

    photo = read(data.getvalue())

    assert photo.size == ((100, 200) if orientation == 6 else (200, 100))
    x = 10 if "left" in corner else photo.width - 10
    y = 10 if "top" in corner else photo.height - 10
    assert max(photo.getpixel((x, y))) < 40
    assert photo.getexif().get(ORIENTATION, 1) == 1, "or the picture could be turned twice"


@pytest.mark.parametrize("size", [(4000, 3000), (8000, 6000), (3000, 151)])
def test_large_jpegs_are_reduced_to_the_working_size(size):
    photo = read(image_bytes(size, "JPEG"))
    assert max(photo.size) == WORKING_SIDE
    assert photo.width / photo.height == pytest.approx(size[0] / size[1], rel=0.01)


@pytest.mark.parametrize(
    ("size", "fmt", "options"),
    [
        ((63, 500), "PNG", {}),
        ((6000, 3), "PNG", {}),
        ((2000, 80), "PNG", {}),
        ((9000, 6000), "JPEG", {}),
        ((6000, 4500), "JPEG", {"progressive": True}),
        ((4000, 3200), "PNG", {}),
        ((16383, 16383), "WEBP", {"lossless": True, "quality": 0, "method": 0}),
    ],
)
def test_sizes_that_cannot_be_inspected_are_refused(size, fmt, options):
    with pytest.raises(BadPhotoSize):
        read(image_bytes(size, fmt, **options))


def test_the_size_is_checked_before_the_pixels_are_decoded(monkeypatch):
    data = image_bytes((9000, 6000), "JPEG")

    def decode(*_):
        raise AssertionError("decoded")

    monkeypatch.setattr("PIL.ImageFile.ImageFile.load", decode)
    with pytest.raises(BadPhotoSize):
        read(data)


@pytest.mark.parametrize("data", [b"", b"not an image", image_bytes(fmt="GIF"), image_bytes(fmt="TIFF")])
def test_other_files_are_not_images(data):
    with pytest.raises(NotAnImage):
        read(data)


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_a_truncated_file_is_refused(fmt):
    data = image_bytes((800, 800), fmt)
    with pytest.raises(NotAnImage):
        read(data[: len(data) // 2])


def test_a_png_with_a_huge_text_chunk_is_refused():
    from PIL.PngImagePlugin import PngInfo

    info = PngInfo()
    info.add_text("comment", "a" * 3_000_000, zip=True)
    with pytest.raises(NotAnImage):
        read(image_bytes(pnginfo=info))


VALID = {fmt: image_bytes((96, 64), fmt) for fmt in ("JPEG", "PNG", "WEBP")}


@given(fmt=st.sampled_from(sorted(VALID)), position=st.integers(0, 2000), junk=st.binary(min_size=1, max_size=40))
def test_damaged_files_never_raise_anything_unexpected(fmt, position, junk):
    data = VALID[fmt]
    position %= len(data)
    try:
        photo = read(data[:position] + junk + data[position + len(junk) :])
    except PhotoError:
        return
    assert photo.mode == "RGB"
