import pytest
from sikka_inspector.api import Place
from sikka_inspector.place import parse_number, parse_pair, read_place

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
