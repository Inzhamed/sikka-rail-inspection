from datetime import UTC, datetime

import pytest
from conftest import camera_photo
from sikka_inspector.photo_origin import Origin, read_origin

NOW = datetime(2026, 12, 23, 12, tzinfo=UTC)
ORAN = (35.69912, -0.64231)
TIME = "2026:12:20 14:05:09"


@pytest.mark.parametrize("order", "<>")
def test_place_and_time_in_both_byte_orders(order):
    origin = read_origin(camera_photo(*ORAN, TIME, "+01:00", order=order), NOW)
    assert origin.lat_lng == pytest.approx(ORAN, abs=1e-4)
    assert origin.taken_at == datetime(2026, 12, 20, 13, 5, 9, tzinfo=UTC)


def test_south_and_east():
    assert read_origin(camera_photo(-33.5, 151.25)).lat_lng == (-33.5, 151.25)


def test_behind_other_blocks():
    jpeg = camera_photo(*ORAN)
    assert read_origin(jpeg[:2] + b"\xff\xe0\x00\x06abcd" + jpeg[2:]).lat_lng


def test_time_here_when_the_camera_does_not_say_its_time_zone():
    assert read_origin(camera_photo(taken_at=TIME), NOW).taken_at == datetime(2026, 12, 20, 14, 5, 9).astimezone(UTC)


def test_one_without_the_other():
    assert read_origin(camera_photo(taken_at=TIME), NOW).lat_lng is None
    assert read_origin(camera_photo(*ORAN), NOW).taken_at is None


@pytest.mark.parametrize(
    "jpeg",
    [
        camera_photo(0, 0),
        camera_photo(*ORAN, sides=("N", "")),
        camera_photo(*ORAN, sides=("N", "X")),
        camera_photo(95, 3),
        camera_photo(36.01, 3.01, second=0),
    ],
    ids=["zero and zero", "no side", "unknown side", "past the pole", "division by zero"],
)
def test_no_place(jpeg):
    assert read_origin(jpeg).lat_lng is None


def test_no_seconds():
    """Some cameras write 0/0."""
    assert read_origin(camera_photo(36.5, 3.25, second=0)).lat_lng == (36.5, 3.25)


@pytest.mark.parametrize(
    "taken_at",
    ["2099:01:01 10:00:00", "2000:01:01 00:00:00", "1970:01:01 00:00:00", "0000:00:00 00:00:00", "2026:13:45 10:00:00"]
    + ["    ", "9999:12:31 23:59:59", "0001:01:01 00:00:00"],
)
def test_no_time(taken_at):
    origin = read_origin(camera_photo(*ORAN, taken_at), NOW)
    assert origin.taken_at is None
    assert origin.lat_lng


def test_other_and_damaged_files():
    whole = camera_photo(*ORAN, TIME)
    for content in [b"", b"\x89PNG not a jpeg", b"\xff\xd8", *(whole[:length] for length in range(0, len(whole), 7))]:
        assert isinstance(read_origin(content, NOW), Origin)
    # The link to the place leads far outside the file.
    link = b"\x88\x25\x00\x04\x00\x00\x00\x01"
    at = whole.index(link) + len(link)
    damaged = whole[:at] + b"\x7f\xff\xff\xff" + whole[at + 4 :]
    assert read_origin(damaged, NOW).lat_lng is None
    assert read_origin(damaged, NOW).taken_at
