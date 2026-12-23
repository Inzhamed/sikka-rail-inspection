import json
from datetime import UTC, datetime
from pathlib import Path

import pytest
from conftest import HEALTHY, JOINT, SQUAT, analysis_json, camera_photo, defect_json, session_json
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


def texts(widget) -> list[str]:
    return [label.text() for label in widget.findChildren(QLabel)]


def test_from_photo_to_saved_defect(window, server, runner):
    assert not window.inspect_button.isEnabled()
    inspect(window, server, runner, SQUAT)
    assert window.focusWidget() is window.result
    assert window.result.accessibleName().startswith("Squat found.")
    assert "Squat, High" in window.photo.accessibleDescription()

    window.save_button.click()
    assert not runner.pending, "a location is required"
    lat, lng = window.form.place.fields["lat"], window.form.place.fields["lng"]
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
    lat, lng = window.form.place.fields["lat"].edit, window.form.place.fields["lng"].edit
    QTest.keyClicks(lat, "36.7512345")
    QApplication.clipboard().setText("35.5, 1.25")
    lng.paste()
    assert (lat.text(), lng.text()) == ("35.5", "1.25")


def test_typed_pair_is_split_when_the_field_is_left(window, server, runner):
    inspect(window, server, runner, SQUAT)
    lat, lng = window.form.place.fields["lat"].edit, window.form.place.fields["lng"].edit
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
    assert "Rail joint found" in texts(window.result)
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

    window.form.place.fields["lat"].edit.setText("36.75")
    window.form.place.fields["lng"].edit.setText("3.06")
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
    assert "Choose at least one to save." in texts(window.choice)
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


# --- damage the model missed ---------------------------------------------------------------


def fill_place(window, lat="36.75", lng="3.06"):
    window.form.place.fields["lat"].edit.setText(lat)
    window.form.place.fields["lng"].edit.setText(lng)


def test_missed_damage_on_a_rail_that_looked_healthy(window, server, runner):
    inspect(window, server, runner, HEALTHY, verdict="healthy")
    assert not window.save_button.isVisible()
    window.missed.button.click()
    squat, cluster = window.choice.missed_boxes.values()
    assert window.focusWidget() is squat
    assert "What do you see?" in texts(window.choice)
    fill_place(window)
    window.save_button.click()
    assert not runner.pending
    assert "Choose what you see." in texts(window.choice)

    cluster.click()
    server.on("POST /defects", (201, defect_json(displayName="Squat cluster", confidence=None, detectionIndex=None)))
    window.save_button.click()
    runner.answer()
    body = json.loads(server.requests[-1].content)
    assert (body["detections"], body["missed"]) == ([], ["SSquats"])
    assert window.message.text().startswith("Defect saved at")
    assert not window.missed.isVisible()


def test_missed_damage_next_to_what_was_found(window, server, runner):
    inspect(window, server, runner, JOINT, HEALTHY, verdict="joint")
    window.missed.button.click()
    assert "What else do you see?" in texts(window.choice)
    window.choice.missed_boxes["Squats"].click()
    assert window.save_button.text() == "&Save 2 findings"
    found = window.choice.boxes[0]
    found.click()
    assert window.save_button.text() == "&Save defect"
    # Closed again, the joint is saved without asking, as if nothing had happened.
    window.missed.button.click()
    assert found.isChecked()
    assert not window.choice.isVisible()
    assert window.save_button.text() == "&Save joint"

    window.missed.button.click()
    window.open_photo(SAMPLE)
    assert not window.missed.button.isChecked()
    assert window.choice.missed() == []


def test_no_damage_without_a_rail(window, server, runner):
    inspect(window, server, runner, verdict="nothing_found", railDetection="no_rail")
    assert not window.missed.isVisible()


# --- what the photo says itself --------------------------------------------------------------


@pytest.fixture
def phone_photo(tmp_path) -> Path:
    path = tmp_path / "phone.jpg"
    path.write_bytes(camera_photo(36.5, 3.25, "2026:01:20 14:05:09", jpeg=SAMPLE.read_bytes()))
    return path


def test_place_and_date_come_from_the_photo(window, server, runner, phone_photo):
    server.on("POST /analyses", (201, analysis_json(SQUAT)))
    window.open_photo(phone_photo)
    window.inspect_button.click()
    runner.answer()
    assert window.form.place.texts() == {"lat": "36.5", "lng": "3.25", "track": "", "km": ""}
    assert window.form.taken.text() == "2026-01-20 14:05"
    assert "This place comes from the photo. Correct it if it is wrong." in texts(window.form)
    assert "camera's clock" in window.form.taken.edit.accessibleDescription()

    window.form.place.fields["lat"].edit.setText("36.6")
    window.form.taken.edit.setText("2026-01-21 9:00")
    assert not any("the photo. Correct" in text for text in texts(window.form))
    server.on("POST /defects", (201, defect_json()))
    window.save_button.click()
    runner.answer()
    body = json.loads(server.requests[-1].content)
    assert (body["location"]["lat"], body["location"]["lng"]) == (36.6, 3.25)
    assert body["photoTakenAt"] == datetime(2026, 1, 21, 9).astimezone(UTC).isoformat()

    window.open_photo(SAMPLE)
    assert not any([*window.form.place.texts().values(), window.form.taken.text()])


def test_wrong_date_is_pointed_at(window, server, runner):
    inspect(window, server, runner, SQUAT)
    fill_place(window)
    window.form.taken.edit.setText("2099-01-01 10:00")
    window.save_button.click()
    assert not runner.pending
    assert window.focusWidget() is window.form.taken.edit
    assert "not in the future" in window.form.taken.edit.accessibleDescription()


# --- correcting saved records ----------------------------------------------------------------


@pytest.fixture
def records(window, server, runner):
    """The window for corrections, open on a record that was saved a moment ago."""
    inspect(window, server, runner, SQUAT)
    fill_place(window)
    server.on("POST /defects", (201, defect_json()))
    window.save_button.click()
    runner.answer()
    listed = [defect_json(), defect_json(id="d2", displayName="Rail joint", kind="joint", severity="low")]
    server.on("GET /defects", (200, {"items": listed, "total": 2}))
    server.on("GET /defects/d1", (200, listed[0]))
    server.on("GET /defects/d2", (200, listed[1]))
    server.on("GET /images/p1", (200, SAMPLE.read_bytes()))
    window.records_button.click()
    runner.answer()
    runner.answer()
    records = window.records
    yield records
    if window.records:
        records._record = None
        records.reject()


def test_the_record_just_saved_is_corrected(window, records, server, runner):
    assert records.list.currentRow() == 0
    assert "High, pending" in texts(records)
    assert "Squat, High" in records.photo.accessibleDescription()
    assert records.place.texts() == {"lat": "36.75", "lng": "3.06", "track": "DZ-04", "km": ""}
    assert not records.save_button.isEnabled()

    records.place.fields["lat"].edit.setText("95")
    records.save_button.click()
    assert not runner.pending
    assert records.focusWidget() is records.place.fields["lat"].edit

    records.place.fields["lat"].edit.setText("35")
    there = {"lat": 35, "lng": 3.06, "trackId": "DZ-04", "kmMarker": None}
    server.on("PATCH /defects/d1", (200, defect_json(location=there)))
    records.save_button.click()
    assert not records.list.isEnabled()
    runner.answer()
    assert "severity" not in json.loads(server.requests[-1].content)
    assert records.message.text() == "Place corrected to line DZ-04, 35.00000, 3.06000."
    assert not records.is_edited
    records.reject()
    assert window.records is None
    assert window.message.text().startswith("Defect saved at 35.00000, 3.06000")


def test_false_alarm_and_back(records, server, runner):
    records.severity.setCurrentIndex(0)
    server.on("PATCH /defects/d1", (200, defect_json(status="false-alarm")), (200, defect_json()))
    records.status_button.click()
    runner.answer()
    assert json.loads(server.requests[-1].content) == {"status": "false-alarm", "seen": {"status": "pending"}}
    assert records.status_button.text() == "Re&open defect"
    assert records.severity.currentText() == "Critical", "what is being changed stays"
    assert "false alarm" in records.list.item(0).text()
    records.status_button.click()
    runner.answer()
    assert records.message.text() == "Defect reopened."


def test_edits_are_not_lost_without_asking(records, runner, monkeypatch):
    asked = []

    def answer(_parent, _text, title, _stay):
        asked.append(title)
        return len(asked) > 2

    monkeypatch.setattr("sikka_inspector.records_window.ask_to_leave", answer)
    records.severity.setCurrentIndex(0)
    records.reject()
    assert records.isVisible()
    records.list.setCurrentRow(1)
    QTest.qWait(250)
    assert records.list.currentRow() == 0, "back to the one that is open"
    assert not runner.pending
    records.list.setCurrentRow(1)
    QTest.qWait(250)
    runner.answer()
    assert asked == ["Close the records?", "Open another record?", "Open another record?"]
    assert "Rail joint" in texts(records)
    assert not records.is_edited


def test_going_down_the_list_loads_only_the_last_one(records, runner):
    records.list.setCurrentRow(1)
    records.list.setCurrentRow(0)
    records.list.setCurrentRow(1)
    QTest.qWait(250)
    assert len(runner.pending) == 1


def test_search_in_the_records(records):
    records.search.edit.setText("joint")
    assert [records.list.item(row).isHidden() for row in range(2)] == [True, False]
    records.search.edit.setText("nothing like this")
    assert records.empty.text() == "No record matches."


def test_no_records_yet(window, server, runner):
    server.on("GET /defects", (200, {"items": [defect_json(canEdit=False)], "total": 1}))
    window.records_button.click()
    runner.answer()
    assert window.records.empty.text() == "There is nothing to correct yet. What you save appears here."
    window.records.reject()


def test_records_wait_for_an_inspection_to_end(window, server, runner):
    server.on("POST /analyses", (201, analysis_json(SQUAT)))
    window.open_photo(SAMPLE)
    window.inspect_button.click()
    assert not window.records_button.isEnabled()
    runner.answer()
    assert window.records_button.isEnabled()
