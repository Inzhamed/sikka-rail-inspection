"""Opening a photo: the bytes for the server and an upright picture for the screen."""

from __future__ import annotations

from pathlib import Path

from PySide6.QtCore import QBuffer, QByteArray, QIODevice, Qt
from PySide6.QtGui import QImage, QImageReader, QTransform

from sikka_inspector.api import Photo
from sikka_inspector.orientation import UPRIGHT, exif_orientation

MEDIA_TYPES = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}
# The server decides what is too large. This only keeps a wrong file from filling the memory.
MAX_FILE_BYTES = 100 * 1024**2
# Enough for a sharp picture on a 4K screen, at a fraction of the memory of a 48 megapixel photo.
SCREEN_SIDE = 2560

# How x and y of the upright picture follow from the stored one: m11, m12, m21, m22.
_TURNS = {
    2: (-1, 0, 0, 1),
    3: (-1, 0, 0, -1),
    4: (1, 0, 0, -1),
    5: (0, 1, 1, 0),
    6: (0, 1, -1, 0),
    7: (0, -1, -1, 0),
    8: (0, -1, 1, 0),
}


class PhotoError(Exception):
    pass


def open_photo(path: Path) -> tuple[Photo, QImage]:
    try:
        if path.stat().st_size > MAX_FILE_BYTES:
            raise PhotoError("This file is too large. Choose a smaller one.")
        content = path.read_bytes()
    except OSError as error:
        raise PhotoError("This file could not be read. Choose another photo.") from error
    media_type, picture = decode(content)
    return Photo(path.name, content, media_type), picture


def decode(content: bytes) -> tuple[str, QImage]:
    """Media type and upright picture of a JPEG, PNG or WebP file."""
    buffer = QBuffer()
    buffer.setData(QByteArray(content))
    buffer.open(QIODevice.OpenModeFlag.ReadOnly)
    reader = QImageReader(buffer)
    reader.setDecideFormatFromContent(True)
    reader.setAutoTransform(True)
    media_type = MEDIA_TYPES.get(bytes(reader.format().data()).decode())
    size = reader.size()
    if max(size.width(), size.height()) > SCREEN_SIDE:
        reader.setScaledSize(size.scaled(SCREEN_SIDE, SCREEN_SIDE, Qt.AspectRatioMode.KeepAspectRatio))
    picture = reader.read() if media_type else QImage()
    if picture.isNull():
        raise PhotoError("This file is not a JPG, PNG or WebP photo. Choose another photo.")
    if media_type != "image/jpeg" and (orientation := exif_orientation(content)) != UPRIGHT:
        picture = picture.transformed(QTransform(*_TURNS[orientation], 0, 0))
    return media_type, picture.convertToFormat(QImage.Format.Format_RGB32)
