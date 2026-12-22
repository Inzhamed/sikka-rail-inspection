import io
import itertools

import pytest
from hypothesis import given, settings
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


def with_extra_scans(count: int) -> bytes:
    """A progressive JPEG whose last scan is repeated: a few bytes each, a full pass over the picture to decode."""
    data = image_bytes((640, 480), "JPEG", progressive=True)
    last = data.rindex(b"\xff\xda")
    tables = data.rindex(b"\xff\xc4", 0, last)
    return data[:-2] + data[tables:-2] * count + data[-2:]


def test_a_jpeg_with_thousands_of_scans_is_refused_without_decoding(monkeypatch):
    assert read(with_extra_scans(20)).size == (640, 480)

    def decode(*_):
        raise AssertionError("decoded")

    monkeypatch.setattr("PIL.ImageFile.ImageFile.load", decode)
    with pytest.raises(BadPhotoSize, match="scans"):
        read(with_extra_scans(5000))


@pytest.mark.parametrize("part", [b"\xff\xfe\x00\x02", b"\xff\xd8", b"\xff\x01"])
def test_a_jpeg_with_millions_of_empty_parts_is_refused(part):
    data = image_bytes((640, 480), "JPEG")
    with pytest.raises(BadPhotoSize, match="parts"):
        read(data[:2] + part * 1_000_000 + data[2:])


def test_only_real_scans_are_counted():
    # The same two bytes inside metadata, and after the end of the picture (where phones append a video).
    marker = b"\xff\xda" * 5000
    data = image_bytes((640, 480), "JPEG", comment=marker, progressive=True)
    assert read(data + marker).size == (640, 480)


def test_decoding_has_a_time_limit(monkeypatch):
    noise = io.BytesIO()
    Image.effect_noise((2400, 2400), 200).save(noise, format="JPEG", quality=90)
    assert len(noise.getvalue()) > 40 * 65536
    # Each look at the clock costs a second. The file is read in blocks, and the clock is checked before each.
    monkeypatch.setattr("app.inference.photo.time.monotonic", itertools.count().__next__)
    with pytest.raises(BadPhotoSize, match="too long"):
        read(noise.getvalue())


def test_a_phone_picture_with_an_embedded_second_picture_is_a_jpeg():
    data = io.BytesIO()
    second = Image.new("RGB", (320, 240))
    Image.new("RGB", (6000, 4000), (128, 120, 110)).save(data, format="MPO", save_all=True, append_images=[second])
    assert Image.open(data).format == "MPO"
    assert read(data.getvalue()).size == (2400, 1600)


VALID = {fmt: image_bytes((96, 64), fmt) for fmt in ("JPEG", "PNG", "WEBP")}


@settings(deadline=None)  # the time per file says nothing here, and slow CI machines fail it
@given(fmt=st.sampled_from(sorted(VALID)), position=st.integers(0, 2000), junk=st.binary(min_size=1, max_size=40))
def test_damaged_files_never_raise_anything_unexpected(fmt, position, junk):
    data = VALID[fmt]
    position %= len(data)
    try:
        photo = read(data[:position] + junk + data[position + len(junk) :])
    except PhotoError:
        return
    assert photo.mode == "RGB"
