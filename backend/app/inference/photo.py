"""Turning an untrusted upload into a picture, without letting it exhaust the memory."""

from typing import BinaryIO

from PIL import Image, ImageOps

FORMATS = ("JPEG", "PNG", "WEBP")
# Limits by what decoding costs in memory (measured in backend/README.md). A normal JPEG can be
# decoded at reduced size; a progressive one keeps all its coefficients; PNG and WebP are always
# decoded in full, with several copies. Phones write normal JPEGs up to 48 megapixels.
MAX_PIXELS = 50_000_000
MAX_PIXELS_PROGRESSIVE = 25_000_000
MAX_PIXELS_OTHER = 12_500_000
MIN_SIDE = 64
# Longer strips would shrink to nothing when resized for the models and the thumbnail.
MAX_ASPECT_RATIO = 20
# Longest side given to the models, which work at 640 px on the rail crop.
WORKING_SIDE = 2400


class PhotoError(Exception):
    pass


class NotAnImage(PhotoError):
    pass


class BadPhotoSize(PhotoError):
    pass


def read_photo(file: BinaryIO) -> Image.Image:
    """Decode an upload to an upright RGB picture of at most WORKING_SIDE pixels.

    Raises only PhotoError. Pillow's decoders can raise almost anything on a hostile file
    (struct.error, SyntaxError, ValueError, OverflowError...), hence the broad excepts.
    """
    try:
        picture = Image.open(file, formats=FORMATS)  # reads the header, not the pixels
    except Image.DecompressionBombError:
        raise BadPhotoSize(_too_many_pixels(MAX_PIXELS)) from None
    except Exception:
        raise NotAnImage("The file is not a JPEG, PNG or WebP image") from None

    _check_size(picture)
    try:
        return _decode(picture)
    except Exception:
        raise NotAnImage("The image is damaged and cannot be read") from None


def _check_size(picture: Image.Image) -> None:
    short, long = sorted(picture.size)
    if picture.format != "JPEG":
        limit = MAX_PIXELS_OTHER
    elif picture.info.get("progressive"):
        limit = MAX_PIXELS_PROGRESSIVE
    else:
        limit = MAX_PIXELS
    if short * long > limit:
        raise BadPhotoSize(_too_many_pixels(limit))
    if short < MIN_SIDE:
        raise BadPhotoSize(f"The photo is too small: each side needs at least {MIN_SIDE} pixels")
    if long > short * MAX_ASPECT_RATIO:
        raise BadPhotoSize(f"The photo is too narrow: the long side can be at most {MAX_ASPECT_RATIO} times the short")


def _too_many_pixels(limit: int) -> str:
    return f"The photo has too many pixels: the limit is {limit // 1_000_000} megapixels for this kind of file"


def _decode(picture: Image.Image) -> Image.Image:
    scale = min(1.0, WORKING_SIDE / max(picture.size))
    target = (max(1, round(picture.width * scale)), max(1, round(picture.height * scale)))
    # Lets libjpeg decode at 1/2, 1/4 or 1/8 size, never below the target. Ignored by other formats.
    picture.draft("RGB", target)
    picture.load()
    if picture.mode != "RGB":
        picture = picture.convert("RGB")
    if picture.size != target:
        picture = picture.resize(target, Image.Resampling.LANCZOS)
    ImageOps.exif_transpose(picture, in_place=True)
    return picture
