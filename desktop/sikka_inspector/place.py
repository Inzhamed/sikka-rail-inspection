"""Reading the location form. Nothing is guessed: what is missing or unclear is an error."""

from __future__ import annotations

import re
from collections.abc import Mapping
from datetime import UTC, datetime

from sikka_inspector.api import Place
from sikka_inspector.photo_origin import OLDEST_PHOTO, is_possible

MAX_TRACK = 40
MAX_NOTE = 2000
MAX_KM = 10_000

WRONG_MOMENT = "Write the date and time like 2026-12-20 14:05, not in the future, or leave it empty."

_SIGN = r"[+-]?"
_POINT = rf"{_SIGN}\d{{1,3}}(?:\.\d+)?"
_COMMA = rf"{_SIGN}\d{{1,3}}(?:,\d+)?"
_NUMBER = re.compile(rf"{_SIGN}\d+(?:[.,]\d+)?", re.ASCII)
_PAIRS = (
    re.compile(rf"({_POINT})(?:\s*[,;]\s*|\s+)({_POINT})", re.ASCII),
    # Decimal commas, as in French: the numbers need a semicolon or a space between them.
    re.compile(rf"({_COMMA})(?:\s*;\s*|,?\s+)({_COMMA})", re.ASCII),
)


def _clean(text: str) -> str:
    return text.replace("\N{MINUS SIGN}", "-").strip()


def parse_number(text: str) -> float | None:
    """A number with a decimal point or a decimal comma."""
    text = _clean(text)
    return float(text.replace(",", ".")) if _NUMBER.fullmatch(text) else None


def parse_pair(text: str) -> tuple[str, str] | None:
    """Latitude and longitude from one text, as maps copy them: "36.75, 3.06"."""
    text = _clean(text).removeprefix("(").removesuffix(")").strip()
    if re.fullmatch(r"[+-]?\d+,\d+", text, re.ASCII):
        return None  # "36,75" is one number with a decimal comma, more often than two whole degrees
    for pattern in _PAIRS:
        if match := pattern.fullmatch(text):
            return match[1].replace(",", "."), match[2].replace(",", ".")
    return None


def read_place(fields: Mapping[str, str]) -> tuple[Place | None, dict[str, str]]:
    """The place, or one message for each field that needs attention. Keys: lat, lng, track, km."""
    errors: dict[str, str] = {}

    def number(key: str, low: float, high: float, message: str) -> float | None:
        value = parse_number(fields[key])
        if value is None or not low <= value <= high:
            errors[key] = message
        return value

    lat = number("lat", -90, 90, "Latitude is a number from -90 to 90.")
    lng = number("lng", -180, 180, "Longitude is a number from -180 to 180.")
    km = number("km", 0, MAX_KM, "Kilometre is a number from 0 to 10000.") if fields["km"].strip() else None
    track = fields["track"].strip()
    if len(track) > MAX_TRACK:
        errors["track"] = f"Line has at most {MAX_TRACK} characters."
    if errors:
        return None, errors
    return Place(lat, lng, track, km), {}


def show_number(value: float) -> str:
    """Without an exponent, which the form would not read back."""
    text = f"{value:.10f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


def show_moment(moment: datetime) -> str:
    """The time here, in the form that `read_moment` reads."""
    return f"{moment.astimezone():%Y-%m-%d %H:%M}"


def read_moment(text: str, now: datetime | None = None) -> datetime | None:
    """When the photo was taken, or None for an empty text. Raises ValueError for anything else."""
    text = " ".join(text.split())
    if not text:
        return None
    if not re.fullmatch(r"\d{4}-\d\d?-\d\d? \d\d?:\d\d", text, re.ASCII):
        raise ValueError(WRONG_MOMENT)
    try:
        typed = datetime.strptime(text, "%Y-%m-%d %H:%M")
        # Windows cannot place moments long before or after now in a time zone.
        moment = typed.astimezone(UTC) if OLDEST_PHOTO.year <= typed.year < 3000 else None
    except (ValueError, OSError, OverflowError) as error:
        raise ValueError(WRONG_MOMENT) from error
    if moment is None or not is_possible(moment, now or datetime.now(UTC)):
        raise ValueError(WRONG_MOMENT)
    return moment
