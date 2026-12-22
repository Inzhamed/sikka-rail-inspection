import struct
import zlib

import pytest
from PySide6.QtCore import QBuffer, QIODevice, QRectF, QSize, QSizeF
from PySide6.QtGui import QColor, QImage
from sikka_inspector.photo_file import PhotoError, decode, open_photo
from sikka_inspector.photo_view import fit, place_labels, to_screen

RED, BLUE = QColor("#FF0000"), QColor("#0000FF")
# Which corner a mark in the top left of the stored pixels ends up in, by EXIF orientation.
CORNERS = {
    1: ("top", "left"),
    2: ("top", "right"),
    3: ("bottom", "right"),
    4: ("bottom", "left"),
    5: ("top", "left"),
    6: ("top", "right"),
    7: ("bottom", "right"),
    8: ("bottom", "left"),
}


def tagged_photo(kind: str, orientation: int) -> bytes:
    picture = QImage(60, 40, QImage.Format.Format_RGB32)
    picture.fill(BLUE)
    for x in range(20):
        for y in range(12):
            picture.setPixelColor(x, y, RED)
    buffer = QBuffer()
    buffer.open(QIODevice.OpenModeFlag.WriteOnly)
    assert picture.save(buffer, kind, 100)
    content = bytes(buffer.data().data())

    tiff = b"MM\x00\x2a" + struct.pack(">IHHHIHHI", 8, 1, 0x0112, 3, 1, orientation, 0, 0)
    if kind == "JPEG":
        payload = b"Exif\x00\x00" + tiff
        return content[:2] + b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload + content[2:]
    if kind == "PNG":
        chunk = b"eXIf" + tiff
        after_header = 8 + 25
        exif = struct.pack(">I", len(tiff)) + chunk + struct.pack(">I", zlib.crc32(chunk))
        return content[:after_header] + exif + content[after_header:]
    body = content[8:] + b"EXIF" + struct.pack("<I", len(tiff)) + tiff
    return b"RIFF" + struct.pack("<I", len(body)) + body


@pytest.mark.parametrize("kind", ["JPEG", "PNG", "WEBP"])
@pytest.mark.parametrize("orientation", CORNERS)
def test_photo_is_turned_upright_like_on_the_server(kind, orientation):
    media_type, picture = decode(tagged_photo(kind, orientation))
    assert media_type == f"image/{kind.lower()}"
    assert picture.size() == (QSize(40, 60) if orientation >= 5 else QSize(60, 40))
    vertical, horizontal = CORNERS[orientation]
    x = 3 if horizontal == "left" else picture.width() - 4
    y = 3 if vertical == "top" else picture.height() - 4
    assert picture.pixelColor(x, y).red() > 200
    assert picture.pixelColor(picture.width() - 1 - x, picture.height() - 1 - y).blue() > 200


def test_large_photo_is_reduced_for_the_screen_only(tmp_path):
    path = tmp_path / "large.jpg"
    picture = QImage(4000, 1000, QImage.Format.Format_RGB32)
    picture.fill(BLUE)
    assert picture.save(str(path))
    photo, shown = open_photo(path)
    assert shown.size() == QSize(2560, 640)
    assert photo.content == path.read_bytes()


@pytest.mark.parametrize("content", [b"", b"not a photo", b"\x89PNG\r\n\x1a\n\x00\x00", b"\xff\xd8\xff\xe0", b"GIF89a"])
def test_not_a_photo(tmp_path, content):
    path = tmp_path / "file.jpg"
    path.write_bytes(content)
    with pytest.raises(PhotoError):
        open_photo(path)


def test_missing_file(tmp_path):
    with pytest.raises(PhotoError):
        open_photo(tmp_path / "gone.jpg")


def test_boxes_follow_the_photo():
    area = fit(QSize(200, 100), QSizeF(400, 400))
    assert area == QRectF(0, 100, 400, 200)
    assert to_screen((0.25, 0.5, 0.75, 1), area) == QRectF(100, 200, 200, 100)


def test_labels_stay_inside_and_apart():
    area = QRectF(0, 0, 300, 300)
    size = QSizeF(100, 20)
    boxes = [QRectF(250, 0, 50, 50), QRectF(240, 5, 50, 50), QRectF(10, 100, 50, 50)]
    labels = place_labels(area, [(box, size) for box in boxes])
    assert all(area.contains(label) for label in labels)
    assert not labels[0].intersects(labels[1])
    assert labels[2].bottom() <= 100
