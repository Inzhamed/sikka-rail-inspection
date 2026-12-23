"""Where and when a photo was taken, as the camera wrote it into the file. Same rules as the website.

Read here because the server keeps the picture only: what is not in the form is never sent on.
"""

from __future__ import annotations

import re
import struct
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta, timezone
from typing import TypeVar

T = TypeVar("T")

# A camera whose clock was never set starts in 1970, 1980 or 2000. The server has the same limit.
OLDEST_PHOTO = datetime(2001, 1, 1, tzinfo=UTC)

_EXIF, _GPS, _TAKEN_AT, _OFFSET = 0x8769, 0x8825, 0x9003, 0x9011
_LAT_SIDE, _LAT, _LNG_SIDE, _LNG = 1, 2, 3, 4
_ASCII, _RATIONAL = 2, 5


@dataclass(frozen=True)
class Origin:
    lat_lng: tuple[float, float] | None = None
    taken_at: datetime | None = None


def read_origin(content: bytes, now: datetime | None = None) -> Origin:
    """From the EXIF data of a JPEG. Whatever is missing, damaged or impossible is unknown, never an error."""
    tiff = _unless_damaged(lambda: _Tiff(_find_exif(content)))
    if tiff is None:
        return Origin()
    return Origin(
        _unless_damaged(lambda: _read_place(tiff)),
        _unless_damaged(lambda: _read_taken_at(tiff, now or datetime.now(UTC))),
    )


def is_possible(moment: datetime, now: datetime) -> bool:
    return OLDEST_PHOTO <= moment <= now


def _unless_damaged(read: Callable[[], T]) -> T | None:
    try:
        return read()
    except (struct.error, ValueError, ZeroDivisionError, OverflowError, OSError):
        return None


def _find_exif(jpeg: bytes) -> bytes:
    """A JPEG is a row of blocks: FF, a type, and a length that counts itself."""
    if not jpeg.startswith(b"\xff\xd8"):
        raise ValueError("Not a JPEG")
    at = 2
    while True:
        marker, size = struct.unpack_from(">HH", jpeg, at)
        # The picture itself starts here, or this is not a block.
        if marker == 0xFFDA or marker < 0xFF00:
            raise ValueError("No EXIF data")
        if marker == 0xFFE1 and jpeg[at + 4 : at + 10] == b"Exif\x00\x00":
            return jpeg[at + 10 : at + 2 + size]
        at += 2 + size


class _Tiff:
    """The part of a TIFF file that EXIF uses: directories of numbered entries."""

    def __init__(self, data: bytes) -> None:
        self._data = data
        self._order = {b"II": "<", b"MM": ">"}[data[:2]] if data[:2] in (b"II", b"MM") else ""
        if not self._order:
            raise ValueError("Not EXIF data")

    def numbers(self, at: int, layout: str) -> tuple[int, ...]:
        return struct.unpack_from(self._order + layout, self._data, at)

    def linked(self, tag: int) -> dict[int, tuple[int, int, int]]:
        """The directory that an entry of the first one leads to."""
        link = self._directory(*self.numbers(4, "I")).get(tag)
        return self._directory(*self.numbers(link[2], "I")) if link else {}

    def _directory(self, start: int) -> dict[int, tuple[int, int, int]]:
        """Type, count and position of each value. Up to four bytes are in the entry, more are where it says."""
        entries = {}
        for index in range(*self.numbers(start, "H")):
            at = start + 2 + index * 12
            tag, kind, count = self.numbers(at, "HHI")
            inside = count <= 4 if kind == _ASCII else kind != _RATIONAL
            entries[tag] = (kind, count, at + 8 if inside else self.numbers(at + 8, "I")[0])
        return entries

    def text(self, entry: tuple[int, int, int] | None) -> str:
        if entry is None or entry[0] != _ASCII:
            return ""
        _, count, at = entry
        return self._data[at : at + count].split(b"\x00")[0].decode("ascii", "replace").strip()


def _read_degrees(tiff: _Tiff, entry: tuple[int, int, int] | None, side: str, sides: str) -> float:
    """Degrees, minutes and seconds, each a fraction, and the side of the equator or of Greenwich."""
    # Without its side it could be the wrong one, and Greenwich runs through Algeria.
    if entry is None or entry[:2] != (_RATIONAL, 3) or len(side) != 1 or side not in sides:
        raise ValueError("No place")
    parts = tiff.numbers(entry[2], "6I")
    # Some cameras write no seconds as 0/0.
    seconds = 0 if parts[4:] == (0, 0) else parts[4] / parts[5]
    value = parts[0] / parts[1] + parts[2] / parts[3] / 60 + seconds / 3600
    return -value if side == sides[1] else value


def _read_place(tiff: _Tiff) -> tuple[float, float] | None:
    gps = tiff.linked(_GPS)
    lat = _read_degrees(tiff, gps.get(_LAT), tiff.text(gps.get(_LAT_SIDE)), "NS")
    lng = _read_degrees(tiff, gps.get(_LNG), tiff.text(gps.get(_LNG_SIDE)), "EW")
    # Zero for both is what a camera writes before it knows where it is.
    if abs(lat) > 90 or abs(lng) > 180 or lat == lng == 0:
        return None
    return round(lat, 5), round(lng, 5)  # a step of the fifth decimal is a metre


def _read_taken_at(tiff: _Tiff, now: datetime) -> datetime | None:
    exif = tiff.linked(_EXIF)
    moment = datetime.strptime(tiff.text(exif.get(_TAKEN_AT)), "%Y:%m:%d %H:%M:%S")
    if moment.year < OLDEST_PHOTO.year - 1:
        return None  # Windows cannot place old moments in a time zone
    if offset := re.fullmatch(r"([+-])(\d\d):(\d\d)", tiff.text(exif.get(_OFFSET)), re.ASCII):
        ahead = timedelta(hours=int(offset[2]), minutes=int(offset[3]))
        moment = moment.replace(tzinfo=timezone(-ahead if offset[1] == "-" else ahead))
    # Without an offset it is the time on the camera, which is read as the time here.
    moment = moment.astimezone(UTC)
    return moment if is_possible(moment, now) else None
