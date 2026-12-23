"""Small parts that the windows share."""

from __future__ import annotations

import re
from functools import partial

from PySide6.QtCore import Qt
from PySide6.QtGui import QAccessible, QAccessibleAnnouncementEvent, QWheelEvent
from PySide6.QtWidgets import (
    QComboBox,
    QGridLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPlainTextEdit,
    QScrollArea,
    QSizePolicy,
    QVBoxLayout,
    QWidget,
)

from sikka_inspector.api import Place
from sikka_inspector.place import parse_pair, read_place, show_number

# Lines the forms up with the result, which has a 2 px focus border around its 8 px margin.
SIDE_MARGIN = 10
SIDE_WIDTH = 380
LEAVE = "Leave without saving"


def text_label(name: str = "", text: str = "") -> QLabel:
    label = QLabel(text)
    label.setObjectName(name)
    label.setWordWrap(True)
    label.setTextFormat(Qt.TextFormat.PlainText)
    return label


def ask(parent: QWidget, text: str, title: str, choices: list[tuple[str, QMessageBox.ButtonRole]]) -> str:
    """The last choice is the safe one. No icon: Qt's warning sign is orange, which means damage here."""
    box = QMessageBox(parent)
    box.setWindowTitle(title)
    box.setText(text)
    for label, role in choices:
        button = box.addButton(label, role)
    box.setDefaultButton(button)
    box.setEscapeButton(button)
    box.exec()
    return box.clickedButton().text() if box.clickedButton() else ""


def ask_to_leave(parent: QWidget, text: str, title: str, stay: str) -> bool:
    roles = QMessageBox.ButtonRole
    return ask(parent, text, title, [(LEAVE, roles.DestructiveRole), (stay, roles.RejectRole)]) == LEAVE


def side_panel(content: QWidget) -> QScrollArea:
    """Scrolls instead of growing past a small laptop screen."""
    scroll = QScrollArea()
    scroll.setWidget(content)
    scroll.setWidgetResizable(True)
    scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
    scroll.setFocusPolicy(Qt.FocusPolicy.NoFocus)
    scroll.setFixedWidth(SIDE_WIDTH)
    return scroll


def keep_height(widget: QWidget) -> QWidget:
    """In a tall window the space goes to the end of the panel, not between the fields."""
    widget.setSizePolicy(QSizePolicy.Policy.Preferred, QSizePolicy.Policy.Maximum)
    return widget


class MessageLine(QLabel):
    """What is happening. Screen readers read it when it changes."""

    def __init__(self) -> None:
        super().__init__()
        self.setWordWrap(True)
        self.setTextFormat(Qt.TextFormat.PlainText)
        self._announced = ""

    def say(self, text: str) -> None:
        self.setText(text)
        # A countdown is one message, not one every second.
        steady = re.sub(r"\d+", "", text)
        if steady and steady != self._announced:
            QAccessible.updateAccessibility(QAccessibleAnnouncementEvent(self, text))
        self._announced = steady


class Dropdown(QComboBox):
    """The wheel scrolls the panel around it, and never changes the value on the way."""

    def __init__(self) -> None:
        super().__init__()
        self.setMinimumHeight(36)  # like the text fields

    def wheelEvent(self, event: QWheelEvent) -> None:
        event.ignore()


class Field(QWidget):
    """A label, a control and, when needed, a hint or what is wrong with its content."""

    def __init__(self, label: str, edit: QLineEdit | QPlainTextEdit | QComboBox) -> None:
        super().__init__()
        self.edit = edit
        name = QLabel(label)
        name.setBuddy(edit)
        edit.setAccessibleName(label.replace("&", ""))
        self._hint = text_label("quiet")
        self._problem = text_label("problem")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(4)
        for widget in (name, edit, self._hint, self._problem):
            layout.addWidget(widget)
        layout.addStretch()
        changed = edit.currentTextChanged if isinstance(edit, QComboBox) else edit.textChanged
        changed.connect(lambda *_: self.set_problem(""))
        self.set_problem("")

    def text(self) -> str:
        return self.edit.toPlainText() if isinstance(self.edit, QPlainTextEdit) else self.edit.text()

    def set_hint(self, text: str) -> None:
        self._hint.setText(text)
        self._show_texts()

    def set_problem(self, text: str) -> None:
        self._problem.setText(text)
        self._show_texts()

    def _show_texts(self) -> None:
        hint, problem = self._hint.text(), self._problem.text()
        self._problem.setVisible(bool(problem))
        self._hint.setVisible(bool(hint) and not problem)
        self.edit.setAccessibleDescription(problem or hint)


class PlaceFields(QWidget):
    """Latitude, longitude, line and kilometre. A pair pasted into one of the first two fills both."""

    def __init__(self) -> None:
        super().__init__()
        self.fields = {
            "lat": Field("L&atitude", QLineEdit()),
            "lng": Field("Lon&gitude", QLineEdit()),
            "track": Field("&Line (optional)", QLineEdit()),
            "km": Field("&Kilometre (optional)", QLineEdit()),
        }
        layout = QGridLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setHorizontalSpacing(12)
        layout.setVerticalSpacing(12)
        for index, field in enumerate(self.fields.values()):
            layout.addWidget(field, index // 2, index % 2)
        layout.setColumnStretch(0, 1)
        layout.setColumnStretch(1, 1)
        self._lengths = {"lat": 0, "lng": 0}
        for key in self._lengths:
            edit = self.fields[key].edit
            edit.textChanged.connect(partial(self._text_changed, key))
            edit.editingFinished.connect(self._split_pair)

    def texts(self) -> dict[str, str]:
        return {key: field.text() for key, field in self.fields.items()}

    def show_place(self, place: Place | None) -> None:
        texts = dict.fromkeys(self.fields, "")
        if place:
            texts = {
                "lat": show_number(place.lat),
                "lng": show_number(place.lng),
                "track": place.track,
                "km": "" if place.km is None else show_number(place.km),
            }
        for key, field in self.fields.items():
            field.edit.setText(texts[key])
            field.edit.setCursorPosition(0)
            field.set_problem("")

    def read(self) -> Place | None:
        """The place, or None after saying what needs attention."""
        self._split_pair()
        place, problems = read_place(self.texts())
        for key, field in self.fields.items():
            field.set_problem(problems.get(key, ""))
        return place

    def focus_problem(self) -> None:
        for field in self.fields.values():
            if field.edit.accessibleDescription():
                field.edit.setFocus()
                return

    def _text_changed(self, key: str, text: str) -> None:
        # Several characters at once is a paste. While typing, "36.75, 3" is not finished yet.
        pasted = len(text) - self._lengths[key] > 1
        self._lengths[key] = len(text)
        if pasted:
            self._split_pair()

    def _split_pair(self) -> None:
        for key in ("lat", "lng"):
            if pair := parse_pair(self.fields[key].text()):
                self.fields["lat"].edit.setText(pair[0])
                self.fields["lng"].edit.setText(pair[1])
                return
