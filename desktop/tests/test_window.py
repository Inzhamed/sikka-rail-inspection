from pathlib import Path

import pytest
from conftest import HEALTHY, JOINT, SQUAT, analysis_json, defect_json, session_json
from PySide6.QtCore import QSettings
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QLabel
from sikka_inspector.sign_in import SignInDialog
from sikka_inspector.window import MainWindow

SAMPLE = Path(__file__).resolve().parents[2] / "frontend" / "public" / "samples" / "squats-1.jpg"


@pytest.fixture(scope="session")
def app() -> QApplication:
    return QApplication.instance() or QApplication([])


@pytest.fixture
def settings(tmp_path) -> QSettings:
    return QSettings(str(tmp_path / "settings.ini"), QSettings.Format.IniFormat)


@pytest.fixture
def window(app, client, runner):
    window = MainWindow(client, lambda *_: False, run=runner)
    window.show()
    window.activateWindow()
    app.processEvents()
    yield window
    window.inspector.jobs.cancel()
    window.close()


def inspect(window, server, runner, *detections, verdict="damage", **changes):
    server.on("POST /analyses", (201, analysis_json(*detections, verdict=verdict, **changes)))
    window.open_photo(SAMPLE)
    window.inspect_button.click()
    runner.answer()


def test_from_photo_to_saved_defect(window, server, runner):
    assert not window.inspect_button.isEnabled()
    inspect(window, server, runner, SQUAT)
    assert window.focusWidget() is window.result
    assert window.result.accessibleName().startswith("Squat found.")
    assert "Squat, High" in window.photo.accessibleDescription()

    window.save_button.click()
    assert not runner.pending, "a location is required"
    lat, lng = window.form.fields["lat"], window.form.fields["lng"]
    assert window.focusWidget() is lat.edit
    assert "Latitude" in lat.edit.accessibleDescription()

    QApplication.clipboard().setText("36.75, 3.06")
    lat.edit.paste()
    assert (lat.text(), lng.text()) == ("36.75", "3.06")
    assert lat.edit.accessibleDescription() == ""

    server.on("POST /defects", (201, defect_json()))
    window.save_button.click()
    runner.answer()
    assert window.message.text().startswith("Defect saved at 36.75000, 3.06000")
    assert not window.save_button.isEnabled()

    window.open_photo(SAMPLE)
    assert (lat.text(), lng.text()) == ("", "")
    assert not window.result.isVisible()


def test_pair_can_be_pasted_into_either_field(window, server, runner):
    inspect(window, server, runner, SQUAT)
    lat, lng = window.form.fields["lat"].edit, window.form.fields["lng"].edit
    QTest.keyClicks(lat, "36.7512345")
    QApplication.clipboard().setText("35.5, 1.25")
    lng.paste()
    assert (lat.text(), lng.text()) == ("35.5", "1.25")


def test_typed_pair_is_split_when_the_field_is_left(window, server, runner):
    inspect(window, server, runner, SQUAT)
    lat, lng = window.form.fields["lat"].edit, window.form.fields["lng"].edit
    lat.setFocus()
    QTest.keyClicks(lat, "36.75, 3.06")
    assert lat.text() == "36.75, 3.06"
    lng.setFocus()
    assert (lat.text(), lng.text()) == ("36.75", "3.06")


@pytest.mark.parametrize(("detections", "verdict"), [([HEALTHY], "healthy"), ([], "nothing_found")])
def test_nothing_to_save(window, server, runner, detections, verdict):
    inspect(window, server, runner, *detections, verdict=verdict)
    assert window.result.isVisible()
    assert not window.form.isVisible()
    assert not window.save_button.isVisible()


def test_joint_is_not_called_a_defect(window, server, runner):
    inspect(window, server, runner, JOINT, verdict="joint")
    texts = [label.text() for label in window.result.findChildren(QLabel)]
    assert "Rail joint found" in texts
    assert window.save_button.text() == "&Save joint"


CLUSTER = {**SQUAT, "displayName": "Squat cluster", "severity": "medium", "box": [0.1, 0.1, 0.9, 0.9]}
APART = {**SQUAT, "box": [0.92, 0.1, 0.99, 0.2]}


def test_several_findings_can_be_saved(window, server, runner):
    inspect(window, server, runner, CLUSTER, SQUAT, HEALTHY, APART, primary=SQUAT)
    boxes = window.choice.boxes
    assert window.choice.isVisible()
    assert [(index, box.isChecked()) for index, box in boxes.items()] == [(0, False), (1, True), (3, False)]
    assert "may be the same thing" in boxes[0].accessibleDescription()
    assert boxes[3].accessibleDescription() == ""
    boxes[3].click()
    assert window.save_button.text() == "&Save 2 findings"

    window.form.fields["lat"].edit.setText("36.75")
    window.form.fields["lng"].edit.setText("3.06")
    # Too old to save: the choice is still there after another inspection of the same photo.
    server.on("POST /defects", (404, {"detail": "x"}), (201, defect_json(samePhoto=[{}])))
    window.save_button.click()
    runner.answer()
    window.inspect_button.click()
    runner.answer()
    window.save_button.click()
    runner.answer()
    assert b'"detections":[1,3]' in server.calls("POST /defects")[-1].content
    assert window.message.text().startswith("2 findings saved at 36.75000, 3.06000")


def test_at_least_one_finding_has_to_be_chosen(window, server, runner):
    inspect(window, server, runner, SQUAT, JOINT)
    first, second = window.choice.boxes.values()
    first.click()
    window.save_button.click()
    assert not runner.pending
    assert window.focusWidget() is first
    assert "Choose at least one to save." in [label.text() for label in window.choice.findChildren(QLabel)]
    second.click()
    assert window.save_button.text() == "&Save joint"


def test_one_finding_is_saved_without_asking(window, server, runner):
    inspect(window, server, runner, SQUAT, HEALTHY)
    assert not window.choice.isVisible()


def test_ended_session_asks_once_and_resumes(window, server, runner, client):
    asked = []

    def sign_in_again(_parent, client):
        asked.append(client)
        client.login("sam@example.org", "password")
        return True

    window._sign_in_again = sign_in_again
    server.on("POST /auth/login", (200, session_json("fresh")))
    server.on("POST /analyses", (401, {"detail": "x"}), (201, analysis_json(SQUAT)))
    window.open_photo(SAMPLE)
    window.inspect_button.click()
    runner.answer()
    QTest.qWait(20)
    runner.answer()
    assert asked == [client]
    assert window.result.isVisible()


def test_sign_in_dialog(app, server, runner, settings, client, monkeypatch):
    monkeypatch.setattr("sikka_inspector.sign_in.SikkaClient", lambda *_: client)
    server.on("POST /auth/login", (401, {"detail": "Invalid email or password"}), (200, session_json()))
    dialog = SignInDialog(settings, run=runner)
    runner.answer()  # the health check
    assert dialog.message.text() == ""

    dialog.sign_in.click()
    assert dialog.message.text() == "Enter your email and password."
    dialog.email.setText("sam@example.org")
    dialog.password.setText("password")
    dialog.sign_in.click()
    assert not dialog.sign_in.isEnabled()
    runner.answer()
    assert "don't match" in dialog.message.text()
    dialog.sign_in.click()
    runner.answer()
    assert dialog.result() == dialog.DialogCode.Accepted
    assert settings.value("email") == "sam@example.org"
    assert "password" not in settings.allKeys()


def test_password_is_not_sent_in_the_clear_without_consent(app, runner, settings, monkeypatch):
    dialog = SignInDialog(settings, run=runner)
    dialog.server.setText("http://sikka.example.org/api")
    dialog.email.setText("sam@example.org")
    dialog.password.setText("password")
    runner.pending.clear()
    monkeypatch.setattr(dialog, "_accept_exposure", lambda: False)
    dialog.sign_in.click()
    assert len(runner.pending) == 1, "only the health check of the new address"
    monkeypatch.setattr(dialog, "_accept_exposure", lambda: True)
    dialog.sign_in.click()
    assert len(runner.pending) == 2
    dialog.reject()


def test_bad_address(app, runner, settings):
    dialog = SignInDialog(settings, run=runner)
    dialog.server.setText("ftp://example.org")
    runner.pending.clear()
    dialog.demo.click()
    assert "not a server address" in dialog.message.text()
    assert not runner.pending
    dialog.reject()
