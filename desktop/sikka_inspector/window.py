"""The main window. It shows the state of an Inspector and passes clicks on to it."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from PySide6.QtCore import QEvent, QSize, Qt, QTimer
from PySide6.QtGui import QCloseEvent, QKeySequence, QShortcut
from PySide6.QtWidgets import (
    QComboBox,
    QFileDialog,
    QFrame,
    QHBoxLayout,
    QLabel,
    QMainWindow,
    QMessageBox,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from sikka_inspector.api import Analysis, Defect, Detection, SikkaClient
from sikka_inspector.background import BackgroundRunner
from sikka_inspector.inspector import Inspector
from sikka_inspector.jobs import Failure, Kind, Run, Waiting
from sikka_inspector.photo_file import PhotoError, open_photo
from sikka_inspector.photo_origin import read_origin
from sikka_inspector.photo_view import PhotoView
from sikka_inspector.records_window import RecordsWindow
from sikka_inspector.save_form import Choice, MissedQuestion, SaveForm
from sikka_inspector.theme import SvgBox, severity_svg
from sikka_inspector.widgets import SIDE_MARGIN, MessageLine, ask, ask_to_leave, side_panel, text_label
from sikka_inspector.wording import finding_text, job_text, plural, result_text, saved_text

CROP_MODES = [("Automatic", "auto"), ("Always", "always"), ("Never", "never")]
CROP_HELP = "Automatic uses close-ups whole and crops other photos to the rail."


class ResultPanel(QFrame):
    """The verdict in words. It takes the focus when a result arrives, so screen readers read it."""

    def __init__(self) -> None:
        super().__init__()
        self.setObjectName("result")
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self._title = text_label("title")
        self._body = text_label()
        self._findings = QVBoxLayout()
        self._findings.setSpacing(4)
        self._how = text_label("quiet")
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
        layout.addWidget(text_label(text=finding_text(detection)), stretch=1)
        return row


class MainWindow(QMainWindow):
    def __init__(
        self,
        client: SikkaClient,
        sign_in_again: Callable[[QWidget, SikkaClient], bool],
        run: Run | None = None,
    ) -> None:
        super().__init__()
        self._run = run or BackgroundRunner(self)
        self.inspector = Inspector(client, self._run, self._refresh)
        self._show_name()
        self._sign_in_again = sign_in_again
        self._asking = False
        # What the widgets show now, to notice what is new.
        self._shown: Analysis | None = None
        self._defect: Defect | None = None
        self._failure: Failure | None = None
        # Open while saved records are being corrected.
        self.records: RecordsWindow | None = None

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
        self.records_button = QPushButton("Recor&ds")
        self.records_button.setToolTip("Ctrl+R")
        self.records_button.setAccessibleDescription("See and correct what is saved")
        self.records_button.clicked.connect(self.open_records)
        self.message = MessageLine()
        self.photo = PhotoView()
        self.result = ResultPanel()
        self.choice = Choice(lambda: self._refresh())
        self.missed = MissedQuestion(self._missed_toggled)
        self.form = SaveForm()
        self.save_button = QPushButton("&Save defect")
        self.save_button.setObjectName("primary")
        self.save_button.setToolTip("Ctrl+S")
        self.save_button.clicked.connect(self._save)
        for keys, button in (
            ("Ctrl+O", self.open_button),
            ("Ctrl+I", self.inspect_button),
            ("Ctrl+S", self.save_button),
            ("Ctrl+R", self.records_button),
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
        toolbar.addWidget(self.records_button)
        toolbar.addWidget(self.inspect_button)

        side = QWidget()
        column = QVBoxLayout(side)
        column.setContentsMargins(0, 0, 0, 0)
        column.setSpacing(16)
        column.addWidget(self.result)
        column.addWidget(self.missed)
        column.addWidget(self.choice)
        column.addWidget(self.form)
        save_row = QHBoxLayout()
        save_row.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        save_row.addWidget(self.save_button)
        column.addLayout(save_row)
        column.addStretch()

        middle = QHBoxLayout()
        middle.setSpacing(16)
        middle.addWidget(self.photo, stretch=1)
        middle.addWidget(side_panel(side))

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
            ask(self, str(error), "The photo was not opened.", [("Close", QMessageBox.ButtonRole.RejectRole)])
            return
        self.photo.show_photo(picture, photo.name)
        # The next photo was taken somewhere else, so the location starts with what that photo says, or empty.
        self.form.start(read_origin(photo.content))
        self.missed.button.setChecked(False)
        self.choice.clear()
        self.inspector.open(photo)
        self.inspect_button.setFocus()

    def _missed_toggled(self, is_open: bool) -> None:
        self.choice.set_missed(is_open)
        self._refresh()
        if is_open:
            next(iter(self.choice.missed_boxes.values())).setFocus()

    def _save(self) -> None:
        if not self.save_button.isEnabled() or not self.choice.read():
            return
        if entered := self.form.read():
            chosen, missed = self.choice.chosen(), self.choice.missed()
            self.inspector.save(entered.place, entered.note, chosen, missed, entered.taken_at)

    def open_records(self) -> None:
        """Starts with the record that was just saved, because that is when people notice a mistake."""
        if self.records or not self.records_button.isEnabled():
            return
        saved = self.inspector.defect
        self.records = RecordsWindow(
            self, self.inspector.client, self._sign_in_again, self._run, saved.id if saved else None
        )
        self.records.corrected.connect(self.inspector.corrected)
        self.records.finished.connect(self._records_closed)
        self.records.open()

    def _records_closed(self) -> None:
        self.records = None
        # Someone else can have signed in there.
        self._show_name()

    def _may_leave(self, title: str) -> bool:
        return not self.inspector.is_saving or ask_to_leave(
            self, "This finding is not saved yet.", title, "Keep waiting"
        )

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
        may_report = analysis is not None and analysis.shows_a_rail
        is_missed = may_report and self.missed.button.isChecked()
        finding = is_missed or (analysis is not None and analysis.can_be_saved)
        can_save = inspector.can_report_missed if is_missed else inspector.can_save
        if analysis:
            self.choice.show_analysis(analysis)
        self.result.setVisible(analysis is not None)
        self.missed.setVisible(may_report and inspector.defect is None)
        self.missed.setEnabled(inspector.can_report_missed)
        self.choice.setVisible(finding and self.choice.is_needed)
        self.choice.setEnabled(can_save)
        self.form.setVisible(finding)
        self.form.setEnabled(can_save)
        self.save_button.setVisible(finding)
        self.save_button.setEnabled(can_save)
        self.save_button.setText(self._save_label() if finding else "&Save defect")
        # One thing at a time: the session can end in either window, and is renewed in one.
        self.records_button.setEnabled(inspector.jobs.job is None)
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
                saving = self._failure.kind is Kind.SAVE and can_save
                (self.save_button if saving else self.inspect_button).setFocus()
        if inspector.jobs.waiting is Waiting.FOR_SIGN_IN and not self._asking:
            self._asking = True
            QTimer.singleShot(0, self._ask_to_sign_in)

    def _save_label(self) -> str:
        chosen = self.choice.chosen()
        count = len(chosen) + len(self.choice.missed())
        if count > 1:
            return f"&Save {plural(count, 'finding')}"
        kinds = {self.inspector.analysis.detections[index].kind for index in chosen}
        return "&Save joint" if kinds == {"joint"} else "&Save defect"

    def _show_message(self) -> None:
        inspector = self.inspector
        text = job_text(inspector.jobs)
        if not text and inspector.defect:
            text = saved_text(inspector.defect)
        elif not text and inspector.photo:
            text = inspector.photo.name
        self.message.say(text)

    def _show_name(self) -> None:
        session = self.inspector.client.session
        self.setWindowTitle(f"Sikka Inspector | {session.user_name if session else 'Not signed in'}")

    def _ask_to_sign_in(self) -> None:
        signed_in = self._sign_in_again(self, self.inspector.client)
        self._asking = False
        if signed_in:
            self._show_name()
            self.inspector.jobs.resume()
        else:
            self.inspector.jobs.give_up()

    def changeEvent(self, event: QEvent) -> None:
        super().changeEvent(event)
        # The severity shapes are drawings, so a style sheet cannot recolour them.
        if event.type() == QEvent.Type.PaletteChange and getattr(self, "_shown", None):
            self.result.show_analysis(self._shown)
