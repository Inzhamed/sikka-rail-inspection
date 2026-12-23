from datetime import UTC, datetime, timedelta

import pytest
from sikka_inspector.api import Place
from sikka_inspector.place import parse_number, parse_pair, read_moment, read_place, show_moment, show_number

EMPTY = {"lat": "", "lng": "", "track": "", "km": ""}


@pytest.mark.parametrize(
    ("text", "pair"),
    [
        ("36.75, 3.06", ("36.75", "3.06")),
        ("36.75,3.06", ("36.75", "3.06")),
        ("(36.75 -3.06)", ("36.75", "-3.06")),
        ("36.75\t3.06\n", ("36.75", "3.06")),
        ("36,75; 3,06", ("36.75", "3.06")),
        ("36,75 3,06", ("36.75", "3.06")),
        ("36,75, 3,06", ("36.75", "3.06")),
        ("\N{MINUS SIGN}36.75, 3", ("-36.75", "3")),
        ("36, 3", ("36", "3")),
    ],
)
def test_pair(text, pair):
    assert parse_pair(text) == pair


@pytest.mark.parametrize("text", ["", "36.75", "36,75", "36.75, 3.06, 12", "36,75,3,06", "36.75, abc", "nan, inf"])
def test_not_a_pair(text):
    assert parse_pair(text) is None


@pytest.mark.parametrize(
    ("text", "number"),
    [("36,75", 36.75), (" -3.06 ", -3.06), ("0", 0.0), ("", None), ("nan", None), ("1e3", None), ("3.", None)],
)
def test_number(text, number):
    assert parse_number(text) == number


def test_location_is_required():
    place, problems = read_place(EMPTY)
    assert place is None
    assert set(problems) == {"lat", "lng"}


def test_out_of_range():
    _, problems = read_place({"lat": "91", "lng": "-181", "track": "x" * 41, "km": "-1"})
    assert set(problems) == {"lat", "lng", "track", "km"}


def test_complete_place():
    fields = {"lat": "36,75", "lng": "3.06", "track": " DZ-04 ", "km": "0"}
    assert read_place(fields) == (Place(36.75, 3.06, "DZ-04", 0.0), {})


@pytest.mark.parametrize("value", [36.75, -0.64231, 0.00001, 0.0, 10_000.0, -180.0, 36.7512345678])
def test_shown_number_is_read_back(value):
    assert parse_number(show_number(value)) == value


def test_moment():
    now = datetime(2026, 12, 23, 12, tzinfo=UTC)
    taken = now - timedelta(days=2)
    assert read_moment(show_moment(taken), now) == taken
    assert read_moment("  ", now) is None
    assert read_moment(" 2026-1-5   9:05 ", now) == datetime(2026, 1, 5, 9, 5).astimezone(UTC)


@pytest.mark.parametrize(
    "text",
    ["yesterday", "2026-12-20", "20/12/2026 14:05", "2026-13-01 10:00", "2026-12-20 25:00", "2026-12-26 10:00"]
    + ["1970-01-01 00:00", "0001-01-01 00:00", "9999-12-31 23:59", "2000-06-01 10:00"],
)
def test_not_a_moment(text):
    with pytest.raises(ValueError, match="Write the date and time like"):
        read_moment(text, datetime(2026, 12, 23, 12, tzinfo=UTC))
