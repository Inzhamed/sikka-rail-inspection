"""The window for correcting saved records. It shows the state of a Records and passes clicks on to it."""

from __future__ import annotations

from collections.abc import Callable

from PySide6.QtCore import QEvent, QSize, Qt, QTimer, Signal
from PySide6.QtWidgets import (
    QDialog,
    QHBoxLayout,
    QLineEdit,
    QListWidget,
    QListWidgetItem,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from sikka_inspector.api import LIST_SIZE, Defect, Record, SikkaClient
from sikka_inspector.jobs import Run, Waiting
from sikka_inspector.photo_file import PhotoError, decode
from sikka_inspector.photo_view import PhotoView
from sikka_inspector.records import Records
from sikka_inspector.theme import SvgBox, record_svg, svg_icon
from sikka_inspector.widgets import (
    SIDE_MARGIN,
    Dropdown,
    Field,
    MessageLine,
    PlaceFields,
    ask_to_leave,
    keep_height,
    side_panel,
    text_label,
)
from sikka_inspector.wording import (
    CHOOSE_RECORD,
    NO_MATCH,
    NO_RECORDS,
    PHOTO_GONE,
    SEVERITY,
    STATUS,
    change_text,
    item_text,
    job_text,
    matches,
    record_text,
)

_ID = Qt.ItemDataRole.UserRole
MARK = 16


class RecordsWindow(QDialog):
    corrected = Signal(object)

    def __init__(
        self,
        parent: QWidget,
        client: SikkaClient,
        sign_in_again: Callable[[QWidget, SikkaClient], bool],
        run: Run,
        wanted: str | None = None,
    ) -> None:
        super().__init__(parent)
        self.setAttribute(Qt.WidgetAttribute.WA_DeleteOnClose)
        self.setWindowTitle("Records")
        self.records = Records(client, run, self._refresh)
        self._sign_in_again = sign_in_again
        self._asking = False
        # What the widgets show now, to notice what is new.
        self._items: tuple[Defect, ...] | None = None
        self._record: Record | None = None
        self._news = ""
        self._place_before: dict[str, str] = {}

        self.search = Field("&Search", QLineEdit())
        self.search.edit.textChanged.connect(self._filter)
        self.list = QListWidget()
        self.list.setAccessibleName("Records you can correct")
        self.list.setIconSize(QSize(MARK, MARK))
        self.list.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.empty = text_label("quiet")
        self.refresh_button = QPushButton("&Refresh")
        self.refresh_button.clicked.connect(self._reload)
        self.message = MessageLine()
        self.photo = PhotoView()

        self._mark = SvgBox(QSize(MARK, MARK))
        self._title = text_label("title")
        self._state = text_label("section")
        self._about = text_label()
        self.place = PlaceFields()
        self.severity = Dropdown()
        for value, name in SEVERITY.items():
            self.severity.addItem(name, value)
        self.save_button = QPushButton("Save &correction")
        self.save_button.setObjectName("primary")
        self.save_button.clicked.connect(self._save)
        self.status_button = QPushButton()
        self.status_button.clicked.connect(self._change_status)
        self._history = text_label("quiet")
        self._build()

        for field in self.place.fields.values():
            field.edit.textChanged.connect(self._show_buttons)
        self.severity.currentIndexChanged.connect(self._show_buttons)
        # Going down the list with the keyboard should not load every record on the way.
        self._open_soon = QTimer(self)
        self._open_soon.setSingleShot(True)
        self._open_soon.setInterval(200)
        self._open_soon.timeout.connect(self._open_current)
        self.list.currentItemChanged.connect(lambda *_: self._open_soon.start())
        self._timer = QTimer(self)
        self._timer.setInterval(1000)
        self._timer.timeout.connect(self._tick)
        self._timer.start()
        self.list.setFocus()
        self.records.load(wanted)

    def _build(self) -> None:
        left = QVBoxLayout()
        left.setSpacing(8)
        for widget in (self.search, self.list, self.empty):
            left.addWidget(widget)
        left.addWidget(self.refresh_button)
        left.setStretchFactor(self.list, 1)
        column = QWidget()
        column.setLayout(left)
        left.setContentsMargins(0, 0, 0, 0)
        column.setFixedWidth(290)

        self.panel = QWidget()
        panel = QVBoxLayout(self.panel)
        panel.setContentsMargins(SIDE_MARGIN, 0, SIDE_MARGIN, 0)
        panel.setSpacing(12)
        heading = QHBoxLayout()
        heading.setSpacing(8)
        heading.addWidget(self._mark)
        heading.addWidget(self._title, stretch=1)
        panel.addLayout(heading)
        for widget in (
            self._state,
            self._about,
            text_label("section", "Where is it really?"),
            text_label("quiet", "The old place stays in the history."),
            keep_height(self.place),
            keep_height(Field("Se&verity", self.severity)),
            self.save_button,
            self.status_button,
            text_label("section", "History"),
            self._history,
        ):
            panel.addWidget(widget)
        panel.addStretch()

        middle = QHBoxLayout()
        middle.setSpacing(16)
        middle.addWidget(column)
        middle.addWidget(self.photo, stretch=1)
        middle.addWidget(side_panel(self.panel))
        layout = QVBoxLayout(self)
        layout.setContentsMargins(16, 16, 16, 16)
        layout.setSpacing(12)
        layout.addWidget(self.message)
        layout.addLayout(middle, stretch=1)
        # Enter in the search field must not press one of them.
        for button in (self.refresh_button, self.save_button, self.status_button):
            button.setAutoDefault(False)
        self.resize(1120, 700)

    # --- actions ---------------------------------------------------------------------------

    @property
    def is_edited(self) -> bool:
        return self._record is not None and (self._place_is_edited or self._severity_is_edited)

    @property
    def _place_is_edited(self) -> bool:
        return self.place.texts() != self._place_before

    @property
    def _severity_is_edited(self) -> bool:
        return self.severity.currentData() != self._record.defect.severity

    def _open_current(self) -> None:
        item = self.list.currentItem()
        # The one that is open, or being opened. One that did not load can be chosen again.
        is_there = self.records.record is not None or self.records.jobs.job is not None
        if item is None or (item.data(_ID) == self.records.wanted and is_there):
            return
        if self._may_leave("Open another record?"):
            self.records.open(item.data(_ID))
        else:
            self._select_wanted()

    def _reload(self) -> None:
        if self._may_leave("Refresh the records?"):
            self.records.load()

    def _save(self) -> None:
        if not self.records.can_correct or not self.is_edited:
            return
        place = None
        if self._place_is_edited:
            place = self.place.read()
            if place is None:
                self.place.focus_problem()
                return
        self.records.correct(place, self.severity.currentData() if self._severity_is_edited else None)

    def _change_status(self) -> None:
        if self.records.can_correct:
            self.records.set_status("pending" if self.records.record.defect.is_closed else "false-alarm")

    def _may_leave(self, title: str) -> bool:
        if self.records.is_correcting:
            return ask_to_leave(self, "This change is not saved yet.", title, "Keep waiting")
        if self.is_edited:
            return ask_to_leave(self, "What you changed is not saved yet.", title, "Keep editing")
        return True

    def reject(self) -> None:
        """Escape and the close button end up here."""
        if not self._may_leave("Close the records?"):
            return
        self._timer.stop()
        self._open_soon.stop()
        self.records.jobs.cancel()
        super().reject()

    # --- showing the state --------------------------------------------------------------------

    def _tick(self) -> None:
        jobs = self.records.jobs
        jobs.tick()
        if jobs.job or jobs.failure:
            self._show_message()

    def _refresh(self) -> None:
        records = self.records
        if records.items is not self._items:
            self._items = records.items
            self._show_list()
        if records.record is not self._record:
            self._show_record(records.record)
        self.panel.setVisible(self._record is not None)
        self.list.setEnabled(not records.is_correcting)
        self.refresh_button.setEnabled(records.jobs.job is None)
        self.place.setEnabled(records.can_correct)
        self.severity.setEnabled(records.can_correct)
        self._show_buttons()
        self._show_message()
        if records.news and records.news != self._news:
            # The button that was pressed has nothing more to do.
            self.list.setFocus()
        self._news = records.news
        if records.jobs.waiting is Waiting.FOR_SIGN_IN and not self._asking:
            self._asking = True
            QTimer.singleShot(0, self._ask_to_sign_in)

    def _show_list(self) -> None:
        self.list.blockSignals(True)
        self.list.clear()
        for defect in self._items or ():
            item = QListWidgetItem(svg_icon(record_svg(defect), MARK), item_text(defect))
            item.setData(_ID, defect.id)
            item.setData(Qt.ItemDataRole.AccessibleTextRole, f"{item_text(defect)}, {SEVERITY[defect.severity]}")
            self.list.addItem(item)
        self.list.blockSignals(False)
        self._select_wanted()
        self._filter()

    def _select_wanted(self) -> None:
        self.list.blockSignals(True)
        rows = [self.list.item(row) for row in range(self.list.count())]
        self.list.setCurrentItem(next((item for item in rows if item.data(_ID) == self.records.wanted), None))
        self.list.blockSignals(False)

    def _filter(self) -> None:
        if self._items is None:
            self.empty.hide()
            return
        shown = 0
        for row, defect in enumerate(self._items):
            is_match = matches(defect, self.search.text())
            self.list.item(row).setHidden(not is_match)
            shown += is_match
        text = "" if shown else NO_MATCH if self._items else NO_RECORDS
        if not text and self.records.is_cut_short:
            text = f"Only the newest {LIST_SIZE} records are listed."
        self.empty.setText(text)
        self.empty.setVisible(bool(text))

    def _show_record(self, record: Record | None) -> None:
        before, self._record = self._record, record
        if record is None:
            self.photo.show_nothing(CHOOSE_RECORD)
            return
        defect = record.defect
        self._mark.set_svg(record_svg(defect))
        self._title.setText(defect.name)
        self._state.setText(f"{SEVERITY[defect.severity]}, {STATUS[defect.status].lower()}")
        self._about.setText(record_text(record))
        self._history.setText("\n\n".join(change_text(change) for change in reversed(record.history)))
        reopen = "Re&open joint" if defect.kind == "joint" else "Re&open defect"
        self.status_button.setText(reopen if defect.is_closed else "Mark as &false alarm")
        if before is None:
            self._show_photo(record)
        else:
            self.photo.show_finding(record.detection)
            self.corrected.emit(defect)
        # A new status leaves what is being typed alone.
        if before is None or (before.defect.place, before.defect.severity) != (defect.place, defect.severity):
            self.place.show_place(defect.place)
            self._place_before = self.place.texts()
            self.severity.setCurrentIndex(self.severity.findData(defect.severity))

    def _show_photo(self, record: Record) -> None:
        try:
            picture = decode(self.records.picture)[1]
        except PhotoError:
            self.photo.show_nothing(PHOTO_GONE)
            return
        self.photo.show_photo(picture, record.defect.name)
        self.photo.show_finding(record.detection)

    def _show_buttons(self) -> None:
        self.save_button.setEnabled(self.records.can_correct and self.is_edited)
        self.status_button.setEnabled(self.records.can_correct)

    def _show_message(self) -> None:
        is_choosing = self.records.items and self.records.record is None
        self.message.say(job_text(self.records.jobs) or self.records.news or (CHOOSE_RECORD if is_choosing else ""))

    def _ask_to_sign_in(self) -> None:
        signed_in = self._sign_in_again(self, self.records.client)
        self._asking = False
        if signed_in:
            self.records.jobs.resume()
        else:
            self.records.jobs.give_up()

    def changeEvent(self, event: QEvent) -> None:
        super().changeEvent(event)
        # The marks are drawings, so a style sheet cannot recolour them.
        if event.type() == QEvent.Type.PaletteChange and getattr(self, "_record", None):
            self._show_list()
            self._mark.set_svg(record_svg(self._record.defect))
