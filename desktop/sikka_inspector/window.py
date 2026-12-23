"""The main window. It shows the state of an Inspector and passes clicks on to it."""

from __future__ import annotations

import re
from collections.abc import Callable
from functools import partial
from pathlib import Path

from PySide6.QtCore import QEvent, QSize, Qt, QTimer
from PySide6.QtGui import QAccessible, QAccessibleAnnouncementEvent, QCloseEvent, QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QCheckBox,
    QComboBox,
    QFileDialog,
    QFrame,
    QGridLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from sikka_inspector.api import Analysis, Defect, Detection, Place, SikkaClient
from sikka_inspector.background import BackgroundRunner
from sikka_inspector.inspector import Inspector
from sikka_inspector.jobs import Failure, Kind, Run, Waiting
from sikka_inspector.photo_file import PhotoError, open_photo
from sikka_inspector.photo_view import PhotoView
from sikka_inspector.place import MAX_NOTE, parse_pair, read_place
from sikka_inspector.theme import SvgBox, severity_svg
from sikka_inspector.wording import finding_text, job_text, plural, result_text, same_spot, saved_text

CROP_MODES = [("Automatic", "auto"), ("Always", "always"), ("Never", "never")]
# Lines the form up with the result, which has a 2 px focus border around its 8 px margin.
SIDE_MARGIN = 10
CROP_HELP = "Automatic uses close-ups whole and crops other photos to the rail."


class ResultPanel(QFrame):
    """The verdict in words. It takes the focus when a result arrives, so screen readers read it."""

    def __init__(self) -> None:
        super().__init__()
        self.setObjectName("result")
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self._title = _label("title")
        self._body = _label()
        self._findings = QVBoxLayout()
        self._findings.setSpacing(4)
        self._how = _label("quiet")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(8, 8, 8, 8)
        layout.setSpacing(8)
        for widget in (self._title, self._body):
            layout.addWidget(widget)
        layout.addLayout(self._findings)
        layout.addWidget(self._how)

    def show_analysis(self, analysis: Analysis) -> None:
        text = result_text(analysis)
        self._title.setText(text.title)
        self._body.setText(text.body)
        self._how.setText(text.how)
        while row := self._findings.takeAt(0):
            row.widget().deleteLater()
        for detection in analysis.detections:
            self._findings.addWidget(self._row(detection))
        self.setAccessibleName(f"{text.title}. {text.body}")
        self.setAccessibleDescription(" ".join(f"{finding_text(d)}." for d in analysis.detections))

    @staticmethod
    def _row(detection: Detection) -> QWidget:
        row = QWidget()
        layout = QHBoxLayout(row)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(8)
        if detection.severity:
            layout.addWidget(SvgBox(QSize(16, 16), severity_svg(detection.severity)))
        layout.addWidget(_label(text=finding_text(detection)), stretch=1)
        return row


class Choice(QWidget):
    """Which findings to save. Only there when the photo has more than one."""

    def __init__(self, changed: Callable[[], None]) -> None:
        super().__init__()
        self._changed = changed
        self._detections: tuple[Detection, ...] = ()
        self._main = 0
        self.boxes: dict[int, QCheckBox] = {}
        self._rows = QVBoxLayout()
        self._rows.setSpacing(4)
        self._problem = _label("problem")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        layout.setSpacing(8)
        layout.addWidget(_label("section", "Which ones do you want to save?"))
        layout.addLayout(self._rows)
        layout.addWidget(self._problem)
        self._problem.hide()

    @property
    def is_needed(self) -> bool:
        return len(self.boxes) > 1

    def clear(self) -> None:
        self._detections = ()

    def show_analysis(self, analysis: Analysis) -> None:
        # The same photo inspected again, for example because its result was too old to save.
        if analysis.detections == self._detections:
            return
        self._detections = analysis.detections
        self._main = analysis.detections.index(analysis.primary) if analysis.primary else 0
        while row := self._rows.takeAt(0):
            row.widget().deleteLater()
        self.boxes = {}
        for index, detection in enumerate(analysis.detections):
            if detection.severity is None:  # healthy rail
                continue
            box = QCheckBox(finding_text(detection))
            box.setChecked(index == self._main)
            box.toggled.connect(self._toggled)
            self.boxes[index] = box
            self._rows.addWidget(box)
            others = [other for place, other in enumerate(analysis.detections) if place != index and other.severity]
            if index != self._main and any(same_spot(detection.box, other.box) for other in others):
                hint = "On the same spot as another one. It may be the same thing."
                box.setAccessibleDescription(hint)
                same = _label("quiet", hint)
                same.setContentsMargins(24, 0, 0, 0)
                self._rows.addWidget(same)
        self._set_problem("")

    def chosen(self) -> list[int]:
        """Positions in the analysis."""
        return [index for index, box in self.boxes.items() if box.isChecked()]

    def read(self) -> list[int] | None:
        """What to save, or None after saying that something has to be chosen."""
        if chosen := self.chosen():
            return chosen
        self._set_problem("Choose at least one to save.")
        next(iter(self.boxes.values())).setFocus()
        return None

    def _toggled(self) -> None:
        self._set_problem("")
        self._changed()

    def _set_problem(self, text: str) -> None:
        self._problem.setText(text)
        self._problem.setVisible(bool(text))


class Field(QWidget):
    """A label, a text box and, when needed, what is wrong with its content."""

    def __init__(self, label: str, edit: QLineEdit | QPlainTextEdit) -> None:
        super().__init__()
        self.edit = edit
        name = QLabel(label)
        name.setBuddy(edit)
        edit.setAccessibleName(label.replace("&", ""))
        self._problem = _label("problem")
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(4)
        for widget in (name, edit, self._problem):
            layout.addWidget(widget)
        layout.addStretch()
        edit.textChanged.connect(lambda *_: self.set_problem(""))
        self.set_problem("")

    def text(self) -> str:
        return self.edit.text() if isinstance(self.edit, QLineEdit) else self.edit.toPlainText()

    def set_problem(self, text: str) -> None:
        self._problem.setText(text)
        self._problem.setVisible(bool(text))
        self.edit.setAccessibleDescription(text)


class PlaceForm(QWidget):
    def __init__(self) -> None:
        super().__init__()
        note = QPlainTextEdit()
        note.setTabChangesFocus(True)
        note.setFixedHeight(72)
        self.fields = {
            "lat": Field("L&atitude", QLineEdit()),
            "lng": Field("Lon&gitude", QLineEdit()),
            "track": Field("&Line (optional)", QLineEdit()),
            "km": Field("&Kilometre (optional)", QLineEdit()),
            "note": Field("&Note for the repair team (optional)", note),
        }
        title = _label("section", "Where was it?")
        hint = _label("quiet", "Type the coordinates, or paste both, like 36.75,\N{NO-BREAK SPACE}3.06.")
        layout = QGridLayout(self)
        layout.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        layout.setHorizontalSpacing(12)
        layout.setVerticalSpacing(12)
        layout.addWidget(title, 0, 0, 1, 2)
        layout.addWidget(hint, 1, 0, 1, 2)
        layout.addWidget(self.fields["lat"], 2, 0)
        layout.addWidget(self.fields["lng"], 2, 1)
        layout.addWidget(self.fields["track"], 3, 0)
        layout.addWidget(self.fields["km"], 3, 1)
        layout.addWidget(self.fields["note"], 4, 0, 1, 2)
        layout.setColumnStretch(0, 1)
        layout.setColumnStretch(1, 1)
        for key in ("lat", "lng"):
            edit = self.fields[key].edit
            edit.textChanged.connect(partial(self._text_changed, key))
            edit.editingFinished.connect(self._split_pair)
        self._lengths = {"lat": 0, "lng": 0}

    def clear(self) -> None:
        for field in self.fields.values():
            field.edit.clear()

    def read(self) -> tuple[Place, str] | None:
        """The place and the note, or None after pointing at the first field that needs attention."""
        self._split_pair()
        place, problems = read_place({key: field.text() for key, field in self.fields.items()})
        note = self.fields["note"].text().strip()
        if len(note) > MAX_NOTE:
            problems["note"] = f"A note has at most {MAX_NOTE} characters."
        for key, field in self.fields.items():
            field.set_problem(problems.get(key, ""))
        if problems:
            next(field for key, field in self.fields.items() if key in problems).edit.setFocus()
            return None
        return place, note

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


class MainWindow(QMainWindow):
    def __init__(
        self,
        client: SikkaClient,
        sign_in_again: Callable[[QWidget, SikkaClient], bool],
        run: Run | None = None,
    ) -> None:
        super().__init__()
        self.setWindowTitle(f"Sikka Inspector | {client.session.user_name if client.session else 'Not signed in'}")
        self.inspector = Inspector(client, run or BackgroundRunner(self), self._refresh)
        self._sign_in_again = sign_in_again
        self._asking = False
        # What the widgets show now, to notice what is new.
        self._shown: Analysis | None = None
        self._defect: Defect | None = None
        self._failure: Failure | None = None
        self._announced = ""

        self.open_button = QPushButton("&Open photo")
        self.open_button.setToolTip("Ctrl+O")
        self.open_button.clicked.connect(self._choose_photo)
        self.crop = QComboBox()
        self.crop.setAccessibleName("Rail crop")
        self.crop.setToolTip(CROP_HELP)
        self.crop.setAccessibleDescription(CROP_HELP)
        for label, value in CROP_MODES:
            self.crop.addItem(label, value)
        self.inspect_button = QPushButton("&Inspect photo")
        self.inspect_button.setObjectName("primary")
        self.inspect_button.setToolTip("Ctrl+I")
        self.inspect_button.clicked.connect(lambda: self.inspector.inspect(self.crop.currentData()))
        self.message = _label()
        self.photo = PhotoView()
        self.result = ResultPanel()
        self.choice = Choice(lambda: self._refresh())
        self.form = PlaceForm()
        self.save_button = QPushButton("&Save defect")
        self.save_button.setObjectName("primary")
        self.save_button.setToolTip("Ctrl+S")
        self.save_button.clicked.connect(self._save)
        for keys, button in (
            ("Ctrl+O", self.open_button),
            ("Ctrl+I", self.inspect_button),
            ("Ctrl+S", self.save_button),
        ):
            QShortcut(QKeySequence(keys), self, button.click)

        self._build()
        self._timer = QTimer(self)
        self._timer.setInterval(1000)
        self._timer.timeout.connect(self._tick)
        self._timer.start()
        self._refresh()
        self.open_button.setFocus()

    def _build(self) -> None:
        crop_label = QLabel("&Rail crop")
        crop_label.setBuddy(self.crop)
        toolbar = QHBoxLayout()
        toolbar.setSpacing(12)
        toolbar.addWidget(self.open_button)
        toolbar.addSpacing(12)
        toolbar.addWidget(crop_label)
        toolbar.addWidget(self.crop)
        toolbar.addStretch()
        toolbar.addWidget(self.inspect_button)

        side = QWidget()
        column = QVBoxLayout(side)
        column.setContentsMargins(0, 0, 0, 0)
        column.setSpacing(16)
        column.addWidget(self.result)
        column.addWidget(self.choice)
        column.addWidget(self.form)
        save_row = QHBoxLayout()
        save_row.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        save_row.addWidget(self.save_button)
        column.addLayout(save_row)
        column.addStretch()
        # Scrolls instead of growing past a small laptop screen.
        scroll = QScrollArea()
        scroll.setWidget(side)
        scroll.setWidgetResizable(True)
        scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        scroll.setFocusPolicy(Qt.FocusPolicy.NoFocus)
        scroll.setFixedWidth(380)

        middle = QHBoxLayout()
        middle.setSpacing(16)
        middle.addWidget(self.photo, stretch=1)
        middle.addWidget(scroll)

        root = QWidget()
        layout = QVBoxLayout(root)
        layout.setContentsMargins(16, 16, 16, 16)
        layout.setSpacing(12)
        layout.addLayout(toolbar)
        layout.addWidget(self.message)
        layout.addLayout(middle, stretch=1)
        self.setCentralWidget(root)
        self.resize(1080, 780)

    # --- actions ---------------------------------------------------------------------------

    def _choose_photo(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Open a rail photo", "", "Photos (*.jpg *.jpeg *.png *.webp)")
        if path:
            self.open_photo(Path(path))

    def open_photo(self, path: Path) -> None:
        if not self._may_leave("Open another photo?"):
            return
        try:
            photo, picture = open_photo(path)
        except PhotoError as error:
            self._ask(str(error), "The photo was not opened.", [("Close", QMessageBox.ButtonRole.RejectRole)])
            return
        self.photo.show_photo(picture, photo.name)
        # The next photo was taken somewhere else, so the location starts empty again.
        self.form.clear()
        self.choice.clear()
        self.inspector.open(photo)
        self.inspect_button.setFocus()

    def _save(self) -> None:
        if not self.inspector.can_save:
            return
        if (findings := self.choice.read()) and (entered := self.form.read()):
            self.inspector.save(*entered, findings)

    def _may_leave(self, title: str) -> bool:
        if not self.inspector.is_saving:
            return True
        leave = "Leave without saving"
        choices = [(leave, QMessageBox.ButtonRole.DestructiveRole), ("Keep waiting", QMessageBox.ButtonRole.RejectRole)]
        return self._ask("This finding is not saved yet.", title, choices) == leave

    def _ask(self, text: str, title: str, choices: list[tuple[str, QMessageBox.ButtonRole]]) -> str:
        """The last choice is the safe one. No icon: Qt's warning sign is orange, which means damage here."""
        box = QMessageBox(self)
        box.setWindowTitle(title)
        box.setText(text)
        for label, role in choices:
            button = box.addButton(label, role)
        box.setDefaultButton(button)
        box.setEscapeButton(button)
        box.exec()
        return box.clickedButton().text() if box.clickedButton() else ""

    def closeEvent(self, event: QCloseEvent) -> None:
        if self._may_leave("Close Sikka Inspector?"):
            self._timer.stop()
            self.inspector.jobs.cancel()
            event.accept()
        else:
            event.ignore()

    # --- showing the state --------------------------------------------------------------------

    def _tick(self) -> None:
        jobs = self.inspector.jobs
        jobs.tick()
        if jobs.job or jobs.failure:
            self._show_message()

    def _refresh(self) -> None:
        inspector, analysis = self.inspector, self.inspector.analysis
        finding = analysis is not None and analysis.can_be_saved
        if finding:
            self.choice.show_analysis(analysis)
        self.choice.setVisible(finding and self.choice.is_needed)
        self.choice.setEnabled(inspector.can_save)
        self.result.setVisible(analysis is not None)
        self.form.setVisible(finding)
        self.form.setEnabled(inspector.can_save)
        self.save_button.setVisible(finding)
        self.save_button.setEnabled(inspector.can_save)
        self.save_button.setText(self._save_label() if finding else "&Save defect")
        self.inspect_button.setEnabled(inspector.can_inspect)
        self.inspect_button.setText("&Inspect again" if analysis else "&Inspect photo")
        self._show_message()

        if analysis is not self._shown:
            self._shown = analysis
            self.photo.show_analysis(analysis)
            if analysis:
                self.result.show_analysis(analysis)
                self.result.setFocus()
        if inspector.defect is not self._defect:
            self._defect = inspector.defect
            if self._defect:
                self.open_button.setFocus()
        if inspector.jobs.failure is not self._failure:
            self._failure = inspector.jobs.failure
            if self._failure:
                saving = self._failure.kind is Kind.SAVE and inspector.can_save
                (self.save_button if saving else self.inspect_button).setFocus()
        if inspector.jobs.waiting is Waiting.FOR_SIGN_IN and not self._asking:
            self._asking = True
            QTimer.singleShot(0, self._ask_to_sign_in)

    def _save_label(self) -> str:
        chosen = self.choice.chosen()
        if len(chosen) > 1:
            return f"&Save {plural(len(chosen), 'finding')}"
        kinds = {self.inspector.analysis.detections[index].kind for index in chosen}
        return "&Save joint" if kinds == {"joint"} else "&Save defect"

    def _show_message(self) -> None:
        inspector = self.inspector
        text = job_text(inspector.jobs)
        if not text and inspector.defect:
            text = saved_text(inspector.defect)
        elif not text and inspector.photo:
            text = inspector.photo.name
        self.message.setText(text)
        # A countdown is one message, not one every second.
        steady = re.sub(r"\d+", "", text)
        if steady and steady != self._announced:
            QAccessible.updateAccessibility(QAccessibleAnnouncementEvent(self.message, text))
        self._announced = steady

    def _ask_to_sign_in(self) -> None:
        signed_in = self._sign_in_again(self, self.inspector.client)
        self._asking = False
        if signed_in:
            self.setWindowTitle(f"Sikka Inspector | {self.inspector.client.session.user_name}")
            self.inspector.jobs.resume()
        else:
            self.inspector.jobs.give_up()

    def changeEvent(self, event: QEvent) -> None:
        super().changeEvent(event)
        # The severity shapes are drawings, so a style sheet cannot recolour them.
        if event.type() == QEvent.Type.PaletteChange and getattr(self, "_shown", None):
            self.result.show_analysis(self._shown)


def _label(name: str = "", text: str = "") -> QLabel:
    label = QLabel(text)
    label.setObjectName(name)
    label.setWordWrap(True)
    label.setTextFormat(Qt.TextFormat.PlainText)
    return label
