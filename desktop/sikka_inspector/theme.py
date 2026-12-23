"""Colours, shapes and the sign plate from docs/design/system.md.

Warm colours only ever mean "needs repair": errors and warnings are written in ink.
"""

from __future__ import annotations

from dataclasses import dataclass

from PySide6.QtCore import QByteArray, QRectF, QSize, Qt
from PySide6.QtGui import QColor, QIcon, QPainter, QPalette, QPixmap
from PySide6.QtSvg import QSvgRenderer
from PySide6.QtWidgets import QApplication, QWidget

from sikka_inspector.api import Defect, Severity
from sikka_inspector.nameplate_path import ARABIC_PATH, ARABIC_WIDTH, LATIN_PATH, LATIN_WIDTH


@dataclass(frozen=True)
class Theme:
    background: str
    card: str
    muted: str
    foreground: str
    muted_foreground: str
    border: str
    control: str
    primary: str
    ring: str
    accent: str
    severity: dict[Severity, str]
    closed: str


LIGHT = Theme(
    background="#EDF0F1",
    card="#FFFFFF",
    muted="#E1E6E8",
    foreground="#14212B",
    muted_foreground="#4C5B66",
    border="#CBD3D7",
    control="#75838D",
    primary="#12408F",
    ring="#12408F",
    accent="#E3EAF6",
    severity={"critical": "#A8121C", "high": "#CF4711", "medium": "#EE9A2B", "low": "#12408F"},
    closed="#6B7A85",
)
DARK = Theme(
    background="#17212B",
    card="#202D39",
    muted="#111A22",
    foreground="#EAEFF2",
    muted_foreground="#AAB7C0",
    border="#364653",
    control="#7E8F9B",
    primary="#2F63C4",
    ring="#9DBDF5",
    accent="#24395A",
    severity={"critical": "#F0524A", "high": "#F57A31", "medium": "#FFB847", "low": "#9DBDF5"},
    closed="#8C9AA5",
)

# Photos do not change with the theme, so neither does what is drawn on them: colour, then text.
PHOTO_TAG: dict[Severity | None, tuple[str, str]] = {
    "critical": ("#A8121C", "#FFFFFF"),
    "high": ("#CF4711", "#FFFFFF"),
    "medium": ("#EE9A2B", "#14212B"),
    "low": ("#12408F", "#FFFFFF"),
    None: ("#4C5B66", "#FFFFFF"),  # healthy
}
RAIL_OUTLINE = "#12408F"

# Shapes in a 24 x 24 box: diamond, triangle, square, ring.
_SHAPES: dict[Severity, str] = {
    "critical": '<path d="M12 1.5 22.5 12 12 22.5 1.5 12Z" fill="{0}"/>',
    "high": '<path d="M12 2.5 22.5 21H1.5Z" fill="{0}"/>',
    "medium": '<path d="M3.5 3.5H20.5V20.5H3.5Z" fill="{0}"/>',
    "low": '<circle cx="12" cy="12" r="8" fill="none" stroke="{0}" stroke-width="3.5"/>',
}
# A closed record needs nobody any more, so its mark is grey: a tick, or a cross for a false alarm.
_CLOSED = {"resolved": "M3.5 12.5 9.5 18.5 20.5 6", "false-alarm": "M5 5 19 19M19 5 5 19"}


def current_theme() -> Theme:
    return DARK if QApplication.styleHints().colorScheme() == Qt.ColorScheme.Dark else LIGHT


def severity_svg(severity: Severity) -> str:
    return _mark(_SHAPES[severity].format(current_theme().severity[severity]))


def record_svg(defect: Defect) -> str:
    if not defect.is_closed:
        return severity_svg(defect.severity)
    path = _CLOSED[defect.status]
    return _mark(f'<path d="{path}" fill="none" stroke="{current_theme().closed}" stroke-width="3.5"/>')


def _mark(shape: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">{shape}</svg>'


def nameplate_svg(plate: str = LIGHT.primary) -> str:
    """The sign: Arabic above Latin, and a gap in the bottom line that stands for a rail joint."""
    return _sign(
        plate,
        width=160,
        height=112,
        line="M109 105H153V7H7V105H99",
        words=((ARABIC_PATH, ARABIC_WIDTH, 38, 20), (LATIN_PATH, LATIN_WIDTH, 25, 67)),
    )


def _compact_sign_svg() -> str:
    """Square, with the Arabic word only: two words are unreadable at 16 to 32 pixels."""
    return _sign(LIGHT.primary, 112, 112, "M75 104H104V8H8V104H61", ((ARABIC_PATH, ARABIC_WIDTH, 32, 38),))


def _sign(plate: str, width: int, height: int, line: str, words: tuple[tuple[str, float, float, float], ...]) -> str:
    paths = ""
    for path, path_width, size, top in words:
        scale = size / 100
        left = (width - path_width * scale) / 2
        paths += f'<path fill="#fff" d="{path}" transform="translate({left} {top}) scale({scale})"/>'
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">'
        f'<rect width="{width}" height="{height}" rx="5" fill="{plate}"/>'
        f'<path d="{line}" fill="none" stroke="#fff" stroke-width="3"/>{paths}</svg>'
    )


def app_icon() -> QIcon:
    icon = QIcon()
    for side in (16, 20, 24, 32, 48, 64, 128, 256):
        pixmap = QPixmap(side, side)
        pixmap.fill(Qt.GlobalColor.transparent)
        painter = QPainter(pixmap)
        paint_svg(painter, _compact_sign_svg() if side <= 32 else nameplate_svg(), QRectF(pixmap.rect()))
        painter.end()
        icon.addPixmap(pixmap)
    return icon


def svg_icon(svg: str, side: int) -> QIcon:
    icon = QIcon()
    for scale in (1, 1.25, 1.5, 2, 3):
        pixmap = QPixmap(round(side * scale), round(side * scale))
        pixmap.fill(Qt.GlobalColor.transparent)
        painter = QPainter(pixmap)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        paint_svg(painter, svg, QRectF(pixmap.rect()))
        painter.end()
        # The same drawing when its row is selected.
        for mode in (QIcon.Mode.Normal, QIcon.Mode.Selected, QIcon.Mode.Disabled):
            icon.addPixmap(pixmap, mode)
    return icon


def paint_svg(painter: QPainter, svg: str, area: QRectF) -> None:
    renderer = QSvgRenderer(QByteArray(svg.encode()))
    renderer.setAspectRatioMode(Qt.AspectRatioMode.KeepAspectRatio)
    renderer.render(painter, area)


class SvgBox(QWidget):
    """A drawing that stays sharp on every screen. Decorative: the words are written next to it."""

    def __init__(self, size: QSize, svg: str = "") -> None:
        super().__init__()
        self._svg = svg
        self.setFixedSize(size)

    def set_svg(self, svg: str) -> None:
        self._svg = svg
        self.update()

    def paintEvent(self, _event: object) -> None:
        if self._svg:
            painter = QPainter(self)
            painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            paint_svg(painter, self._svg, QRectF(self.rect()))


def apply_theme(app: QApplication) -> None:
    theme = current_theme()
    palette = QPalette()
    roles = QPalette.ColorRole
    for role, color in {
        roles.Window: theme.background,
        roles.WindowText: theme.foreground,
        roles.Base: theme.card,
        roles.AlternateBase: theme.muted,
        roles.Text: theme.foreground,
        roles.PlaceholderText: theme.muted_foreground,
        roles.Button: theme.card,
        roles.ButtonText: theme.foreground,
        roles.ToolTipBase: theme.card,
        roles.ToolTipText: theme.foreground,
        roles.Highlight: theme.primary,
        roles.HighlightedText: "#FFFFFF",
        roles.Accent: theme.primary,
        roles.Link: theme.ring,
    }.items():
        palette.setColor(role, QColor(color))
    for role in (roles.WindowText, roles.Text, roles.ButtonText):
        palette.setColor(QPalette.ColorGroup.Disabled, role, QColor(theme.muted_foreground))
    app.setPalette(palette)
    app.setStyleSheet(_stylesheet(theme))


def _stylesheet(theme: Theme) -> str:
    return f"""
    QLabel#title {{ font-size: 15pt; font-weight: 600; }}
    QLabel#section {{ font-weight: 600; }}
    QLabel#quiet {{ color: {theme.muted_foreground}; }}
    QLabel#problem {{ font-weight: 600; }}

    QFrame#result {{ border: 2px solid transparent; border-radius: 6px; }}
    QFrame#result:focus {{ border-color: {theme.ring}; }}

    QPushButton {{
        background: {theme.card}; color: {theme.foreground};
        border: 1px solid {theme.control}; border-radius: 6px; padding: 7px 15px;
    }}
    QPushButton:hover {{ background: {theme.accent}; }}
    QPushButton:focus {{ border: 2px solid {theme.ring}; padding: 6px 14px; }}
    QPushButton:disabled {{ color: {theme.muted_foreground}; background: transparent; border-color: {theme.border}; }}
    QPushButton#primary {{ background: {theme.primary}; color: #FFFFFF; border-color: {theme.primary}; }}
    QPushButton#primary:hover {{ border-color: {theme.foreground}; }}
    QPushButton#primary:focus {{ border: 3px double #FFFFFF; padding: 5px 13px; }}
    QPushButton#primary:disabled {{
        background: {theme.muted}; color: {theme.muted_foreground}; border-color: {theme.border};
    }}

    QLineEdit, QPlainTextEdit {{
        background: {theme.card}; color: {theme.foreground};
        border: 1px solid {theme.control}; border-radius: 6px; padding: 6px 8px;
    }}
    QLineEdit:focus, QPlainTextEdit:focus {{ border: 2px solid {theme.ring}; padding: 5px 7px; }}
    QLineEdit:disabled, QPlainTextEdit:disabled {{
        background: transparent; color: {theme.muted_foreground}; border-color: {theme.border};
    }}
    QListWidget {{
        background: {theme.card}; color: {theme.foreground};
        border: 1px solid {theme.control}; border-radius: 6px; padding: 2px; outline: none;
    }}
    QListWidget:focus {{ border: 2px solid {theme.ring}; padding: 1px; }}
    QListWidget::item {{ padding: 6px; border-radius: 4px; }}
    QListWidget::item:hover {{ background: {theme.muted}; }}
    QListWidget::item:selected {{ background: {theme.accent}; color: {theme.foreground}; }}

    QCheckBox {{ spacing: 8px; }}
    QCheckBox::indicator {{ width: 16px; height: 16px; }}
    QCheckBox::indicator:unchecked {{
        width: 14px; height: 14px; background: {theme.card}; border: 1px solid {theme.control};
    }}
    QScrollArea, QScrollArea > QWidget > QWidget {{ background: transparent; border: none; }}
    """
