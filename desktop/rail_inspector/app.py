"""Rail Inspector: desktop field tool for Rail View Guardian.

Sends photos to the API for analysis and saves confirmed defects with their
location. All models and data stay on the server; the app only keeps the server
URL and last e-mail in the user's settings.
"""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path

from PySide6.QtCore import QObject, QRunnable, QSettings, Qt, QThreadPool, Signal
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import (
    QApplication,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QDoubleSpinBox,
    QFileDialog,
    QFormLayout,
    QGroupBox,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from rail_inspector.api import DEFAULT_SERVER, ApiError, RailViewClient

STYLE = """
QWidget { background: #111318; color: #e5e7eb; font-family: 'Segoe UI', sans-serif; font-size: 13px; }
QGroupBox { border: 1px solid #262a33; border-radius: 8px; margin-top: 14px; padding: 10px; background: #171a21; }
QGroupBox::title { subcontrol-origin: margin; left: 10px; padding: 0 4px; color: #9ca3af; font-weight: 600; }
QPushButton { background: #262a33; border-radius: 6px; padding: 7px 14px; }
QPushButton:hover { background: #323744; }
QPushButton:disabled { color: #6b7280; }
QPushButton#primary { background: #6366f1; color: white; font-weight: 600; }
QPushButton#primary:hover { background: #4f46e5; }
QLineEdit, QComboBox, QDoubleSpinBox, QPlainTextEdit {
    background: #0b0d11; border: 1px solid #2d323d; border-radius: 6px; padding: 5px 7px;
}
QLabel#image { background: #0b0d11; border: 1px dashed #2d323d; border-radius: 8px; color: #6b7280; }
QLabel#verdict { font-size: 15px; font-weight: 600; }
"""

CROP_MODES = [("Automatic", "auto"), ("Always crop to the rail", "always"), ("Never crop", "never")]


class _Signals(QObject):
    done = Signal(object)
    failed = Signal(str)


class Task(QRunnable):
    """Runs a blocking API call off the UI thread."""

    def __init__(self, work: Callable[[], object]) -> None:
        super().__init__()
        self.work = work
        self.signals = _Signals()

    def run(self) -> None:
        try:
            self.signals.done.emit(self.work())
        except ApiError as error:
            self.signals.failed.emit(str(error))
        except Exception as error:  # noqa: BLE001 - surface anything unexpected to the user
            self.signals.failed.emit(f"Unexpected error: {error}")


class LoginDialog(QDialog):
    def __init__(self, settings: QSettings) -> None:
        super().__init__()
        self.setWindowTitle("Rail Inspector · Sign in")
        self.settings = settings
        self.client: RailViewClient | None = None

        self.server = QLineEdit(str(settings.value("server", DEFAULT_SERVER)))
        self.email = QLineEdit(str(settings.value("email", "")))
        self.password = QLineEdit()
        self.password.setEchoMode(QLineEdit.EchoMode.Password)
        self.status = QLabel("")
        self.status.setWordWrap(True)

        form = QFormLayout()
        form.addRow("Server", self.server)
        form.addRow("Email", self.email)
        form.addRow("Password", self.password)

        buttons = QDialogButtonBox()
        self.sign_in = buttons.addButton("Sign in", QDialogButtonBox.ButtonRole.AcceptRole)
        self.sign_in.setObjectName("primary")
        self.demo = buttons.addButton("Use demo access", QDialogButtonBox.ButtonRole.ActionRole)
        self.sign_in.clicked.connect(lambda: self._connect(demo=False))
        self.demo.clicked.connect(lambda: self._connect(demo=True))

        layout = QVBoxLayout(self)
        layout.addLayout(form)
        layout.addWidget(self.status)
        layout.addWidget(buttons)
        self.resize(420, 0)

    def _connect(self, demo: bool) -> None:
        client = RailViewClient(self.server.text().strip() or DEFAULT_SERVER)
        self.status.setText("Connecting…")
        self.sign_in.setEnabled(False)
        self.demo.setEnabled(False)
        task = Task(
            client.login_demo if demo else lambda: client.login(self.email.text().strip(), self.password.text())
        )
        task.signals.done.connect(lambda _session: self._accepted(client))
        task.signals.failed.connect(self._failed)
        QThreadPool.globalInstance().start(task)

    def _accepted(self, client: RailViewClient) -> None:
        self.settings.setValue("server", client.server)
        self.settings.setValue("email", self.email.text().strip())
        self.client = client
        self.accept()

    def _failed(self, message: str) -> None:
        self.status.setText(message)
        self.sign_in.setEnabled(True)
        self.demo.setEnabled(True)


class MainWindow(QMainWindow):
    def __init__(self, client: RailViewClient) -> None:
        super().__init__()
        self.client = client
        self.image_path: Path | None = None
        self.analysis: dict | None = None
        user = client.session.user if client.session else {"name": "?", "role": "?"}
        self.setWindowTitle(f"Rail Inspector · {user['name']} ({user['role']})")

        self.original = self._image_label("Open a rail photo to start")
        self.result = self._image_label("The model output appears here")

        open_button = QPushButton("Open photo…")
        open_button.clicked.connect(self.open_photo)
        self.crop = QComboBox()
        for label, value in CROP_MODES:
            self.crop.addItem(label, value)
        self.analyze_button = QPushButton("Analyse")
        self.analyze_button.setObjectName("primary")
        self.analyze_button.setEnabled(False)
        self.analyze_button.clicked.connect(self.analyze)

        controls = QHBoxLayout()
        controls.addWidget(open_button)
        controls.addWidget(QLabel("Rail crop"))
        controls.addWidget(self.crop)
        controls.addStretch()
        controls.addWidget(self.analyze_button)

        images = QHBoxLayout()
        images.addWidget(self.original)
        images.addWidget(self.result)

        self.verdict = QLabel("")
        self.verdict.setObjectName("verdict")
        self.details = QLabel("")
        self.details.setWordWrap(True)

        location = QGroupBox("Location")
        self.lat = self._coordinate(-90, 90, 36.7538)
        self.lng = self._coordinate(-180, 180, 3.0588)
        self.track = QLineEdit()
        self.track.setPlaceholderText("e.g. DZ-04")
        self.km = QDoubleSpinBox()
        self.km.setRange(0, 10_000)
        self.km.setDecimals(1)
        self.km.setSpecialValueText("unknown")
        self.notes = QPlainTextEdit()
        self.notes.setPlaceholderText("Notes for the maintenance team (optional)")
        self.notes.setFixedHeight(60)
        form = QFormLayout(location)
        form.addRow("Latitude", self.lat)
        form.addRow("Longitude", self.lng)
        form.addRow("Track / line", self.track)
        form.addRow("Kilometre post", self.km)
        form.addRow("Notes", self.notes)

        self.save_button = QPushButton("Save defect")
        self.save_button.setObjectName("primary")
        self.save_button.setEnabled(False)
        self.save_button.clicked.connect(self.save)
        self.status = QLabel("Ready")

        layout = QVBoxLayout()
        layout.addLayout(controls)
        layout.addLayout(images, stretch=1)
        layout.addWidget(self.verdict)
        layout.addWidget(self.details)
        layout.addWidget(location)
        footer = QHBoxLayout()
        footer.addWidget(self.status, stretch=1)
        footer.addWidget(self.save_button)
        layout.addLayout(footer)
        root = QWidget()
        root.setLayout(layout)
        self.setCentralWidget(root)
        self.resize(900, 820)

    @staticmethod
    def _image_label(placeholder: str) -> QLabel:
        label = QLabel(placeholder)
        label.setObjectName("image")
        label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        label.setMinimumSize(380, 320)
        return label

    @staticmethod
    def _coordinate(low: float, high: float, value: float) -> QDoubleSpinBox:
        box = QDoubleSpinBox()
        box.setRange(low, high)
        box.setDecimals(6)
        box.setValue(value)
        return box

    @staticmethod
    def _show(label: QLabel, pixmap: QPixmap) -> None:
        label.setPixmap(
            pixmap.scaled(label.size(), Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation)
        )

    def _run(self, work: Callable[[], object], on_done: Callable[[object], None], busy: str) -> None:
        self.status.setText(busy)
        self.analyze_button.setEnabled(False)
        self.save_button.setEnabled(False)
        task = Task(work)
        task.signals.done.connect(on_done)
        task.signals.failed.connect(self._failed)
        QThreadPool.globalInstance().start(task)

    def _failed(self, message: str) -> None:
        self.status.setText("Error")
        self.analyze_button.setEnabled(self.image_path is not None)
        self.save_button.setEnabled(bool(self.analysis and self.analysis["verdict"] == "defect"))
        QMessageBox.warning(self, "Rail Inspector", message)

    def open_photo(self) -> None:
        path, _ = QFileDialog.getOpenFileName(self, "Open rail photo", "", "Images (*.jpg *.jpeg *.png)")
        if not path:
            return
        self.image_path = Path(path)
        self.analysis = None
        self._show(self.original, QPixmap(path))
        self.result.setText("Press Analyse to run the models")
        self.verdict.setText("")
        self.details.setText("")
        self.analyze_button.setEnabled(True)
        self.save_button.setEnabled(False)
        self.status.setText(self.image_path.name)

    def analyze(self) -> None:
        path, mode = self.image_path, self.crop.currentData()

        def work() -> tuple[dict, bytes]:
            analysis = self.client.analyze(path, mode)
            return analysis, self.client.image(analysis["annotatedImageId"])

        self._run(work, self._analysed, "Analysing…")

    def _analysed(self, payload: object) -> None:
        analysis, annotated = payload
        self.analysis = analysis
        pixmap = QPixmap()
        pixmap.loadFromData(annotated)
        self._show(self.result, pixmap)

        primary = analysis["primary"]
        if analysis["verdict"] == "defect":
            self.verdict.setText(f"⚠ {primary['displayName']} detected · {primary['confidence']:.0%}")
            self.verdict.setStyleSheet("color: #f87171;")
        elif analysis["verdict"] == "healthy":
            self.verdict.setText("✓ Healthy rail, nothing to save")
            self.verdict.setStyleSheet("color: #34d399;")
        else:
            self.verdict.setText("Nothing recognised. Try a closer, top-down photo of the rail head.")
            self.verdict.setStyleSheet("color: #9ca3af;")

        found = ", ".join(f"{d['displayName']} {d['confidence']:.0%}" for d in analysis["detections"]) or "none"
        rail = {"cropped": "rail found and cropped", "not_found": "no rail found", "skipped": "rail crop skipped"}
        crop, server_ms = rail[analysis["railDetection"]], analysis["timingsMs"]["total"]
        self.details.setText(f"Detections: {found} · {crop} · server time {server_ms:.0f} ms")
        self.analyze_button.setEnabled(True)
        self.save_button.setEnabled(analysis["verdict"] == "defect")
        self.status.setText("Analysis done")

    def save(self) -> None:
        analysis_id = self.analysis["id"]
        km = self.km.value() or None
        args = (
            analysis_id,
            self.lat.value(),
            self.lng.value(),
            self.track.text().strip(),
            km,
            self.notes.toPlainText(),
        )
        self._run(lambda: self.client.save_defect(*args), self._saved, "Saving…")

    def _saved(self, defect: object) -> None:
        self.analysis = None
        self.analyze_button.setEnabled(True)
        self.status.setText(f"Saved {defect['displayName']} on {defect['location']['trackId'] or 'unknown track'}")
        QMessageBox.information(self, "Rail Inspector", "Defect saved. It is now on the dashboard map.")


def main() -> int:
    app = QApplication(sys.argv)
    app.setApplicationName("Rail Inspector")
    app.setOrganizationName("Rail View Guardian")
    app.setStyleSheet(STYLE)
    settings = QSettings()
    login = LoginDialog(settings)
    if login.exec() != QDialog.DialogCode.Accepted or login.client is None:
        return 0
    window = MainWindow(login.client)
    window.show()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
