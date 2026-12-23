"""What to save, where it was, and when the photo was taken."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime

from PySide6.QtWidgets import QCheckBox, QHBoxLayout, QLineEdit, QPlainTextEdit, QPushButton, QVBoxLayout, QWidget

from sikka_inspector.api import Analysis, Detection, MissedType, Place
from sikka_inspector.photo_origin import Origin
from sikka_inspector.place import MAX_NOTE, read_moment, show_moment, show_number
from sikka_inspector.widgets import SIDE_MARGIN, Field, PlaceFields, keep_height, text_label
from sikka_inspector.wording import MISSED, finding_text, same_spot

SAME_SPOT = "On the same spot as another one. It may be the same thing."
PLACE_HINT = "Type the coordinates, or paste both, like 36.75,\N{NO-BREAK SPACE}3.06."
PLACE_FROM_PHOTO = "This place comes from the photo. Correct it if it is wrong."
DATE_FROM_PHOTO = "From the photo. Correct it if the camera's clock was wrong."


class MissedQuestion(QWidget):
    """The model can miss damage, next to what it found or instead of it."""

    def __init__(self, toggled: Callable[[bool], None]) -> None:
        super().__init__()
        self.button = QPushButton()
        self.button.setCheckable(True)
        self.button.toggled.connect(self._show_label)
        self.button.toggled.connect(toggled)
        row = QHBoxLayout()
        row.addWidget(self.button)
        row.addStretch()
        layout = QVBoxLayout(self)
        layout.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        layout.setSpacing(8)
        layout.addWidget(text_label("quiet", "Do you see damage that the model missed?"))
        layout.addLayout(row)
        self._show_label(False)

    def _show_label(self, is_open: bool) -> None:
        self.button.setText("Nothing was &missed" if is_open else "Report &missed damage")


class Choice(QWidget):
    """Which findings to save, and which damage the model missed. Hidden when there is nothing to choose."""

    def __init__(self, changed: Callable[[], None]) -> None:
        super().__init__()
        self._changed = changed
        self._detections: tuple[Detection, ...] = ()
        self._main = 0
        self._is_missed = False
        self.boxes: dict[int, QCheckBox] = {}
        self.missed_boxes: dict[MissedType, QCheckBox] = {}

        self._found = QWidget()
        found = QVBoxLayout(self._found)
        found.setContentsMargins(0, 0, 0, 0)
        found.setSpacing(8)
        found.addWidget(text_label("section", "Which ones do you want to save?"))
        self._rows = QVBoxLayout()
        self._rows.setSpacing(4)
        found.addLayout(self._rows)

        self._missed = QWidget()
        missed = QVBoxLayout(self._missed)
        missed.setContentsMargins(0, 0, 0, 0)
        missed.setSpacing(4)
        self._question = text_label("section")
        missed.addWidget(self._question)
        for kind, (name, explanation) in MISSED.items():
            box = QCheckBox(name)
            box.setAccessibleDescription(explanation)
            box.toggled.connect(self._toggled)
            self.missed_boxes[kind] = box
            missed.addWidget(box)
            missed.addWidget(_under_box(explanation))

        self._problem = text_label("problem")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        layout.setSpacing(12)
        for widget in (self._found, self._missed, self._problem):
            layout.addWidget(widget)
        self._set_problem("")
        self._arrange()

    @property
    def is_needed(self) -> bool:
        return self._is_missed or len(self.boxes) > 1

    def clear(self) -> None:
        self._show_detections((), 0)
        for box in self.missed_boxes.values():
            box.setChecked(False)
        self.set_missed(False)

    def show_analysis(self, analysis: Analysis) -> None:
        # The same photo inspected again, for example because its result was too old to save.
        if analysis.detections != self._detections:
            main = analysis.detections.index(analysis.primary) if analysis.primary else 0
            self._show_detections(analysis.detections, main)

    def _show_detections(self, detections: tuple[Detection, ...], main: int) -> None:
        self._detections, self._main = detections, main
        while row := self._rows.takeAt(0):
            row.widget().deleteLater()
        self.boxes = {}
        for index, detection in enumerate(detections):
            if detection.severity is None:  # healthy rail
                continue
            box = QCheckBox(finding_text(detection))
            box.setChecked(index == main)
            box.toggled.connect(self._toggled)
            self.boxes[index] = box
            self._rows.addWidget(box)
            others = [other for place, other in enumerate(detections) if place != index and other.severity]
            if index != main and any(same_spot(detection.box, other.box) for other in others):
                box.setAccessibleDescription(SAME_SPOT)
                self._rows.addWidget(_under_box(SAME_SPOT))
        self._set_problem("")
        self._arrange()

    def set_missed(self, is_missed: bool) -> None:
        self._is_missed = is_missed
        if not is_missed and len(self.boxes) == 1:
            # The only finding is saved without asking, so it cannot stay unticked where nobody sees it.
            next(iter(self.boxes.values())).setChecked(True)
        self._set_problem("")
        self._arrange()

    def _arrange(self) -> None:
        self._found.setVisible(len(self.boxes) > (0 if self._is_missed else 1))
        self._missed.setVisible(self._is_missed)
        self._question.setText("What else do you see?" if self.boxes else "What do you see?")

    def chosen(self) -> list[int]:
        """Positions in the analysis."""
        return [index for index, box in self.boxes.items() if box.isChecked()]

    def missed(self) -> list[MissedType]:
        return [kind for kind, box in self.missed_boxes.items() if self._is_missed and box.isChecked()]

    def read(self) -> bool:
        """True when there is something to save, otherwise False after saying what has to be chosen."""
        if self._is_missed and not self.missed():
            self._set_problem("Choose what you see.")
            next(iter(self.missed_boxes.values())).setFocus()
            return False
        if not self.chosen() and not self.missed():
            self._set_problem("Choose at least one to save.")
            next(iter(self.boxes.values())).setFocus()
            return False
        return True

    def _toggled(self) -> None:
        self._set_problem("")
        self._changed()

    def _set_problem(self, text: str) -> None:
        self._problem.setText(text)
        self._problem.setVisible(bool(text))


def _under_box(text: str) -> QWidget:
    label = text_label("quiet", text)
    label.setContentsMargins(24, 0, 0, 4)
    return label


@dataclass(frozen=True)
class Entered:
    place: Place
    note: str
    taken_at: datetime | None


class SaveForm(QWidget):
    def __init__(self) -> None:
        super().__init__()
        note = QPlainTextEdit()
        note.setTabChangesFocus(True)
        note.setFixedHeight(72)
        taken = QLineEdit()
        taken.setPlaceholderText("2026-12-20 14:05")
        self.place = PlaceFields()
        self.taken = Field("Photo &taken (optional)", taken)
        self.note = Field("&Note for the repair team (optional)", note)
        # What the photo said, as it is written in the fields.
        self._from_photo: tuple[str, str] | None = None
        self._date_from_photo = ""
        self._hint = text_label("quiet")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        layout.setSpacing(12)
        for widget in (text_label("section", "Where was it?"), self._hint):
            layout.addWidget(widget)
        for widget in (self.place, self.taken, self.note):
            layout.addWidget(keep_height(widget))
        for field in (self.place.fields["lat"], self.place.fields["lng"], self.taken):
            field.edit.textChanged.connect(self._say_where_from)
        self.start(Origin())

    def start(self, origin: Origin) -> None:
        """For another photo: only what that photo says itself, nothing from the last one."""
        self._from_photo = tuple(map(show_number, origin.lat_lng)) if origin.lat_lng else None
        self._date_from_photo = show_moment(origin.taken_at) if origin.taken_at else ""
        self.place.show_place(Place(*origin.lat_lng) if origin.lat_lng else None)
        self.taken.edit.setText(self._date_from_photo)
        self.note.edit.clear()
        self._say_where_from()

    def _say_where_from(self) -> None:
        texts = self.place.texts()
        is_from_photo = (texts["lat"], texts["lng"]) == self._from_photo
        self._hint.setText(PLACE_FROM_PHOTO if is_from_photo else PLACE_HINT)
        date = self.taken.text()
        self.taken.set_hint(DATE_FROM_PHOTO if date and date == self._date_from_photo else "")

    def read(self) -> Entered | None:
        """What was entered, or None after pointing at the first field that needs attention."""
        place = self.place.read()
        note, taken_at, moment_problem = self.note.text().strip(), None, ""
        try:
            taken_at = read_moment(self.taken.text())
        except ValueError as error:
            moment_problem = str(error)
        self.taken.set_problem(moment_problem)
        is_too_long = len(note) > MAX_NOTE
        self.note.set_problem(f"A note has at most {MAX_NOTE} characters." if is_too_long else "")
        if place is None:
            self.place.focus_problem()
        elif moment_problem:
            self.taken.edit.setFocus()
        elif is_too_long:
            self.note.edit.setFocus()
        else:
            return Entered(place, note, taken_at)
        return None
