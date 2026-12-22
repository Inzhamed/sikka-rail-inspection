"""The EXIF orientation of PNG and WebP files.

The server turns every photo upright before it computes boxes. Qt does the same for JPEG only, so
for the other two formats the tag is read here. Otherwise the boxes would land on a sideways photo.
"""

from __future__ import annotations

import struct
from collections.abc import Iterator

UPRIGHT = 1
_ORIENTATION_TAG = 0x0112


def exif_orientation(content: bytes) -> int:
    """1 to 8 as defined by EXIF. 1 when there is no usable tag."""
    try:
        for name, payload in _chunks(content):
            if name in (b"eXIf", b"EXIF"):
                return _read_tag(payload.removeprefix(b"Exif\x00\x00"))
    except struct.error:  # a damaged file
        pass
    return UPRIGHT


def _chunks(content: bytes) -> Iterator[tuple[bytes, bytes]]:
    if content.startswith(b"\x89PNG\r\n\x1a\n"):
        at = 8
        while at + 8 <= len(content):
            size, name = struct.unpack_from(">I4s", content, at)
            yield name, content[at + 8 : at + 8 + size]
            at += size + 12  # length, name and checksum
    elif content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        at = 12
        while at + 8 <= len(content):
            name, size = struct.unpack_from("<4sI", content, at)
            yield name, content[at + 8 : at + 8 + size]
            at += 8 + size + size % 2


def _read_tag(tiff: bytes) -> int:
    order = {b"II": "<", b"MM": ">"}.get(tiff[:2])
    if order is None:
        return UPRIGHT
    (directory,) = struct.unpack_from(f"{order}I", tiff, 4)
    (count,) = struct.unpack_from(f"{order}H", tiff, directory)
    for index in range(count):
        tag, _, _, value = struct.unpack_from(f"{order}HHIH", tiff, directory + 2 + index * 12)
        if tag == _ORIENTATION_TAG:
            return value if 1 <= value <= 8 else UPRIGHT
    return UPRIGHT
