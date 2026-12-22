"""Sikka Inspector: a field tool that sends rail photos to the Sikka API and saves the findings.

Models and data stay on the server. The app keeps only the server address and the last email.
"""

from __future__ import annotations

import sys

from PySide6.QtCore import QSettings
from PySide6.QtWidgets import QApplication, QDialog, QWidget

from sikka_inspector.api import SikkaClient
from sikka_inspector.sign_in import SignInDialog
from sikka_inspector.theme import app_icon, apply_theme
from sikka_inspector.window import MainWindow


def create_app() -> QApplication:
    app = QApplication(sys.argv)
    app.setApplicationName("Sikka Inspector")
    app.setOrganizationName("Sikka")
    app.setStyle("Fusion")
    font = app.font()
    font.setPointSizeF(11)
    app.setFont(font)
    app.setWindowIcon(app_icon())
    apply_theme(app)
    app.styleHints().colorSchemeChanged.connect(lambda _: apply_theme(app))
    return app


def main() -> int:
    app = create_app()
    settings = QSettings()

    def sign_in_again(parent: QWidget, client: SikkaClient) -> bool:
        return SignInDialog(settings, client, parent).exec() == QDialog.DialogCode.Accepted

    dialog = SignInDialog(settings)
    if dialog.exec() != QDialog.DialogCode.Accepted:
        return 0
    window = MainWindow(dialog.client, sign_in_again)
    window.show()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
