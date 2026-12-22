"""Turning an untrusted upload into a picture, without letting it exhaust the memory."""

import re
import time
from typing import BinaryIO

from PIL import Image, ImageOps

FORMATS = ("JPEG", "PNG", "WEBP")
# Limits by what decoding costs in memory (measured in backend/README.md). A normal JPEG can be
# decoded at reduced size; a progressive one keeps all its coefficients; PNG and WebP are always
# decoded in full, with several copies. Phones write normal JPEGs up to 48 megapixels.
MAX_PIXELS = 50_000_000
MAX_PIXELS_PROGRESSIVE = 25_000_000
MAX_PIXELS_OTHER = 12_500_000
# Every scan of a progressive JPEG is a full pass over the picture, even when it holds no data. Encoders
# write about 10; a 10 MB file has room for 150,000, which kept a decoder busy for ten minutes.
MAX_JPEG_SCANS = 100
# Real files have a few dozen parts, each up to 64 KB. Millions of empty ones are slow to step over.
MAX_JPEG_PARTS = 1000
# Decoding a large photo takes under a second on a laptop, and may take ten times longer on a free server.
DECODE_SECONDS = 30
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
    _check_jpeg_parts(file)
    timed = _TimeLimited(file, DECODE_SECONDS)
    try:
        picture = Image.open(timed, formats=FORMATS)  # reads the header, not the pixels
    except Image.DecompressionBombError:
        raise BadPhotoSize(_too_many_pixels(MAX_PIXELS)) from None
    except Exception:
        raise NotAnImage("The file is not a JPEG, PNG or WebP image") from None

    _check_size(picture)
    try:
        return _decode(picture)
    except TimeoutError:
        raise BadPhotoSize("The photo takes too long to decode") from None
    except Exception:
        raise NotAnImage("The image is damaged and cannot be read") from None


class _TimeLimited:
    """A file that stops giving data after a while.

    A running decoder cannot be interrupted, but Pillow hands it a JPEG or PNG in blocks of 64 KB.
    Refusing the next block ends the work, and frees the only worker for the other visitors.
    """

    def __init__(self, file: BinaryIO, seconds: float) -> None:
        self._file = file
        self._deadline = time.monotonic() + seconds
        self.seek, self.tell = file.seek, file.tell

    def read(self, size: int = -1) -> bytes:
        if time.monotonic() > self._deadline:
            raise TimeoutError
        return self._file.read(size)


def _is_jpeg(picture: Image.Image) -> bool:
    # MPO is a JPEG followed by more pictures, such as a depth map. Some phones write it as .jpg.
    return picture.format in ("JPEG", "MPO")


# In compressed data 0xFF is always followed by 0x00 or by a restart marker (D0 to D7).
_NEXT_MARKER = re.compile(rb"\xff[^\x00\xff\xd0-\xd7]")


def _check_jpeg_parts(file: BinaryIO) -> None:
    """Count the scans by walking from marker to marker, as the decoder will, but without decoding.

    Following the segment lengths matters: thumbnails, colour profiles and the videos some phones
    append can all contain the same bytes as a scan marker.
    """
    file.seek(0)
    data = file.read()
    file.seek(0)
    if not data.startswith(b"\xff\xd8"):
        return
    parts, scans, position = 0, 0, 2
    while match := _NEXT_MARKER.search(data, position):
        marker, position = data[match.start() + 1], match.end()
        if marker == 0xD9:  # end of the picture
            break
        parts += 1
        scans += marker == 0xDA
        if scans > MAX_JPEG_SCANS or parts > MAX_JPEG_PARTS:
            raise BadPhotoSize(f"The photo is built from too many scans or parts (at most {MAX_JPEG_SCANS} scans)")
        if marker not in (0x01, 0xD8):  # these two have no content
            position += int.from_bytes(data[position : position + 2], "big")


def _check_size(picture: Image.Image) -> None:
    short, long = sorted(picture.size)
    if not _is_jpeg(picture):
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
    # The colour profile goes too. Converting with it would hand an untrusted profile to another
    # parser, for a slightly richer red on some phones; the defect model only sees gray.
    picture.info = {}
    return picture
