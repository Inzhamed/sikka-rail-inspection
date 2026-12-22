"""The photo, with what the model found drawn over it."""

from __future__ import annotations

from PySide6.QtCore import QPointF, QRectF, QSize, QSizeF, Qt
from PySide6.QtGui import QColor, QFontMetricsF, QImage, QPainter, QPaintEvent, QPen, QPixmap
from PySide6.QtWidgets import QSizePolicy, QWidget

from sikka_inspector.api import Analysis, Box, Detection
from sikka_inspector.theme import PHOTO_TAG, RAIL_OUTLINE, current_theme
from sikka_inspector.wording import describe_findings, percent

KEYLINE = 1.5
LABEL_GAP = 2


def fit(photo: QSize, frame: QSizeF) -> QRectF:
    """The largest centred area of this shape inside the frame."""
    size = QSizeF(photo).scaled(frame, Qt.AspectRatioMode.KeepAspectRatio)
    return QRectF((frame.width() - size.width()) / 2, (frame.height() - size.height()) / 2, size.width(), size.height())


def to_screen(box: Box, area: QRectF) -> QRectF:
    x1, y1, x2, y2 = box
    return QRectF(
        area.x() + x1 * area.width(),
        area.y() + y1 * area.height(),
        (x2 - x1) * area.width(),
        (y2 - y1) * area.height(),
    )


def place_labels(area: QRectF, items: list[tuple[QRectF, QSizeF]]) -> list[QRectF]:
    """Above the box when there is room, otherwise inside it. Never outside the photo or on top of each other."""

    def clamp(value: float, low: float, high: float) -> float:
        return max(low, min(value, max(low, high)))

    placed: list[QRectF] = []
    for box, size in items:
        lowest = area.bottom() - size.height()
        left = clamp(box.x(), area.left(), area.right() - size.width())
        label = QRectF(
            QPointF(left, clamp(box.y() - size.height() - LABEL_GAP, area.top(), lowest)),
            size,
        )
        # At most one move for each label already there, so this always ends.
        for _ in range(len(placed)):
            hit = next((other for other in placed if other.intersects(label)), None)
            if hit is None:
                break
            label.moveTop(clamp(hit.bottom() + LABEL_GAP, area.top(), lowest))
        placed.append(label)
    return placed


class PhotoView(QWidget):
    def __init__(self) -> None:
        super().__init__()
        self._picture = QImage()
        self._scaled = QPixmap()
        self._analysis: Analysis | None = None
        self.setMinimumSize(320, 280)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
        self.setAccessibleName("No photo open")

    def show_photo(self, picture: QImage, name: str) -> None:
        self._picture, self._scaled, self._analysis = picture, QPixmap(), None
        self.setAccessibleName(f"Rail photo {name}")
        self.setAccessibleDescription("")
        self.update()

    def show_analysis(self, analysis: Analysis | None) -> None:
        self._analysis = analysis
        self.setAccessibleDescription(describe_findings(analysis) if analysis else "")
        self.update()

    def sizeHint(self) -> QSize:
        return QSize(640, 640)

    def paintEvent(self, _event: QPaintEvent) -> None:
        theme = current_theme()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.fillRect(self.rect(), QColor(theme.muted))
        if self._picture.isNull():
            painter.setPen(QColor(theme.muted_foreground))
            hint = "Open a photo to start.\nIt works best from above, close to the rail head."
            painter.drawText(self.rect(), Qt.AlignmentFlag.AlignCenter | Qt.TextFlag.TextWordWrap, hint)
            return

        area = fit(self._picture.size(), QSizeF(self.size()))
        painter.drawPixmap(area.topLeft(), self._photo_for(area.size()))
        if self._analysis:
            painter.setClipRect(area)
            self._paint_findings(painter, area, self._analysis)

    def _photo_for(self, size: QSizeF) -> QPixmap:
        """The photo in the exact number of screen pixels, kept until the window or the screen changes."""
        ratio = self.devicePixelRatioF()
        pixels = QSize(max(1, round(size.width() * ratio)), max(1, round(size.height() * ratio)))
        if self._scaled.size() != pixels:
            self._scaled = QPixmap.fromImage(
                self._picture.scaled(
                    pixels, Qt.AspectRatioMode.IgnoreAspectRatio, Qt.TransformationMode.SmoothTransformation
                )
            )
        self._scaled.setDevicePixelRatio(ratio)
        return self._scaled

    def _paint_findings(self, painter: QPainter, area: QRectF, analysis: Analysis) -> None:
        if analysis.rail_box:
            _outline(painter, to_screen(analysis.rail_box, area), RAIL_OUTLINE, 2, dashed=True)
        for detection in analysis.detections:
            _outline(painter, to_screen(detection.box, area), PHOTO_TAG[detection.severity][0], 3)

        font = self.font()
        font.setBold(True)
        painter.setFont(font)
        metrics = QFontMetricsF(font)
        texts = [_label(detection) for detection in analysis.detections]
        sizes = [QSizeF(metrics.horizontalAdvance(text) + 12, metrics.height() + 4) for text in texts]
        boxes = [to_screen(detection.box, area) for detection in analysis.detections]
        labels = place_labels(area, list(zip(boxes, sizes, strict=True)))
        for detection, text, label in zip(analysis.detections, texts, labels, strict=True):
            background, foreground = PHOTO_TAG[detection.severity]
            painter.fillRect(label, QColor(background))
            painter.setPen(QColor(foreground))
            painter.drawText(label, Qt.AlignmentFlag.AlignCenter, text)


def _label(detection: Detection) -> str:
    return f"{detection.name} {percent(detection.confidence)}"


def _outline(painter: QPainter, box: QRectF, color: str, width: float, dashed: bool = False) -> None:
    """A white keyline under the colour, because rust and timber are warm too."""
    painter.setBrush(Qt.BrushStyle.NoBrush)
    join = Qt.PenJoinStyle.MiterJoin
    painter.setPen(QPen(QColor("#FFFFFF"), width + 2 * KEYLINE, Qt.PenStyle.SolidLine, Qt.PenCapStyle.SquareCap, join))
    painter.drawRect(box)
    pen = QPen(QColor(color), width, Qt.PenStyle.SolidLine, Qt.PenCapStyle.FlatCap, join)
    if dashed:
        pen.setDashPattern([10 / width, 5 / width])
    painter.setPen(pen)
    painter.drawRect(box)
