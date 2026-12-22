"""The sign-in dialog, at the start and again when a session ends."""

from __future__ import annotations

from PySide6.QtCore import QSettings, QSize, Qt, QTimer
from PySide6.QtWidgets import (
    QDialog,
    QFormLayout,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QMessageBox,
    QPushButton,
    QVBoxLayout,
    QWidget,
)

from sikka_inspector.api import DEFAULT_SERVER, SikkaClient, exposes_password
from sikka_inspector.background import BackgroundRunner
from sikka_inspector.jobs import Job, JobRunner, Kind, Run
from sikka_inspector.theme import SvgBox, current_theme, nameplate_svg
from sikka_inspector.wording import job_text


class SignInDialog(QDialog):
    """`client` is the signed-in client once the dialog is accepted.

    With an `ended` client the server is fixed and there is no demo button: the work that waits
    belongs to that server and to a person with an account.
    """

    def __init__(
        self,
        settings: QSettings,
        ended: SikkaClient | None = None,
        parent: QWidget | None = None,
        run: Run | None = None,
    ) -> None:
        super().__init__(parent)
        self.setWindowTitle("Sign in | Sikka Inspector")
        self._settings = settings
        self._again = ended is not None
        self.client = ended or SikkaClient()
        self.jobs = JobRunner(run or BackgroundRunner(self), lambda: self.client.health(), self._refresh)

        self.server = QLineEdit(ended.server if ended else str(settings.value("server", DEFAULT_SERVER)))
        self.server.setEnabled(not self._again)
        self.email = QLineEdit(str(settings.value("email", "")))
        self.password = QLineEdit()
        self.password.setEchoMode(QLineEdit.EchoMode.Password)
        self.message = QLabel()
        self.message.setWordWrap(True)
        self.message.setAlignment(Qt.AlignmentFlag.AlignTop)

        self.sign_in = QPushButton("&Sign in")
        self.sign_in.setObjectName("primary")
        self.sign_in.setDefault(True)
        self.sign_in.clicked.connect(self._sign_in)
        self.demo = QPushButton("Open the &demo")
        self.demo.setAutoDefault(False)
        self.demo.setToolTip("No account needed")
        self.demo.setVisible(not self._again)
        self.demo.clicked.connect(self._start_demo)
        self.server.editingFinished.connect(self._connect)

        self._build()
        self._timer = QTimer(self)
        self._timer.setInterval(1000)
        self._timer.timeout.connect(self._tick)
        self._timer.start()
        if self._again:
            self.message.setText("Your session ended. Sign in to continue.")
        else:
            self._connect(force=True)
        (self.password if self.email.text() else self.email).setFocus()

    def _build(self) -> None:
        name = QLabel("Sikka Inspector")
        name.setObjectName("title")
        about = QLabel("Sikka: rail defect detection from photos")
        about.setObjectName("quiet")
        words = QVBoxLayout()
        words.setSpacing(4)
        words.addStretch()
        words.addWidget(name)
        words.addWidget(about)
        words.addStretch()
        header = QHBoxLayout()
        header.setSpacing(16)
        header.addWidget(SvgBox(QSize(103, 72), nameplate_svg(current_theme().primary)))
        header.addLayout(words, stretch=1)

        form = QFormLayout()
        form.setVerticalSpacing(12)
        form.setHorizontalSpacing(16)
        form.addRow("Ser&ver", self.server)
        form.addRow("&Email", self.email)
        form.addRow("&Password", self.password)

        buttons = QHBoxLayout()
        buttons.addWidget(self.demo)
        buttons.addStretch()
        buttons.addWidget(self.sign_in)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(24, 24, 24, 24)
        layout.setSpacing(24)
        layout.addLayout(header)
        layout.addLayout(form)
        # Room for three lines, so the buttons do not move when a message appears.
        self.message.setMinimumHeight(self.message.fontMetrics().lineSpacing() * 3)
        layout.addWidget(self.message)
        layout.addLayout(buttons)
        self.setMinimumWidth(480)

    def _connect(self, force: bool = False) -> bool:
        """Point the client at the typed server. Also wakes a sleeping server while the user types."""
        if self._again:
            return True
        try:
            client = SikkaClient(self.server.text())
        except ValueError:
            self.jobs.cancel()
            self.message.setText("This is not a server address. It looks like https://example.org/api.")
            return False
        self.server.setText(client.server)
        if force or client.server != self.client.server:
            self.client = client
            self.jobs.start(Job(Kind.CONNECT, client.health, lambda _: None))
        return True

    def _sign_in(self) -> None:
        if not self._connect():
            return
        email, password = self.email.text().strip(), self.password.text()
        if not email or not password:
            self.message.setText("Enter your email and password.")
            (self.password if email else self.email).setFocus()
            return
        if exposes_password(self.client.server) and not self._accept_exposure():
            return
        client = self.client
        self.jobs.start(Job(Kind.SIGN_IN, lambda: client.login(email, password), lambda _: self._opened(email)))

    def _start_demo(self) -> None:
        if self._connect():
            self.jobs.start(Job(Kind.START_DEMO, self.client.login_demo, lambda _: self._opened()))

    def _accept_exposure(self) -> bool:
        box = QMessageBox(self)
        box.setWindowTitle("Connection not encrypted")
        box.setText("Your password can be read on the way to this server.")
        box.setInformativeText(
            f"{self.client.server} does not use HTTPS. Ask for an address that starts with https://."
        )
        send = box.addButton("Send password anyway", QMessageBox.ButtonRole.AcceptRole)
        keep = box.addButton("Don't send", QMessageBox.ButtonRole.RejectRole)
        box.setDefaultButton(keep)
        box.setEscapeButton(keep)
        box.exec()
        return box.clickedButton() is send

    def _opened(self, email: str | None = None) -> None:
        self._settings.setValue("server", self.client.server)
        if email:
            self._settings.setValue("email", email)
        self.accept()

    def _tick(self) -> None:
        self.jobs.tick()
        if self.jobs.job or self.jobs.failure:
            self._refresh()

    def _refresh(self) -> None:
        self.message.setText(job_text(self.jobs))
        busy = self.jobs.job is not None and self.jobs.job.kind is not Kind.CONNECT
        for widget in (self.email, self.password, self.sign_in, self.demo):
            widget.setEnabled(not busy)
        self.server.setEnabled(not busy and not self._again)

    def done(self, result: int) -> None:
        self._timer.stop()
        self.jobs.cancel()
        super().done(result)
