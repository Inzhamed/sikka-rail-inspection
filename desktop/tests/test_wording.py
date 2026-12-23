import re

from conftest import HEALTHY, JOINT, SQUAT, analysis_json, change_json, defect_json
from sikka_inspector.api import Analysis, Change, Defect, Record
from sikka_inspector.wording import (
    change_text,
    corrected_text,
    describe_findings,
    item_text,
    matches,
    record_text,
    result_text,
    same_spot,
    saved_text,
    wait,
)


def text_for(*detections, **changes):
    return result_text(Analysis.from_json(analysis_json(*detections, **changes)))


def test_verdicts():
    assert text_for(SQUAT).title == "Squat found"
    joint = text_for(JOINT, verdict="joint")
    assert f"{joint.title}. {joint.body}" == (
        "Rail joint found. Joints are a normal part of the track. Check it regularly."
    )
    assert text_for(HEALTHY, verdict="healthy").body == "The model can miss damage, so look at the photo yourself."
    assert text_for(verdict="nothing_found").title == "No rail surface recognised"


def test_a_photo_that_was_not_inspected_says_why_and_what_to_do():
    how = text_for(verdict="nothing_found", railDetection="no_rail").how
    assert "did not look for damage" in how
    assert "set the rail crop to Always" in how


def test_a_poor_photo_is_said_before_anything_else():
    grainy = text_for(SQUAT, photoProblems=["noisy"])
    assert grainy.title == "Possible squat"
    assert grainy.body.startswith("The photo is grainy. In grainy photos the model often sees damage")
    assert "needs repair" not in grainy.body
    dark = text_for(HEALTHY, verdict="healthy", photoProblems=["blurred", "dark"]).body
    assert dark.startswith("The photo is blurred and very dark. The model can miss damage in it.")
    assert dark.endswith("so look at the photo yourself.")


def test_an_older_server_does_not_check_the_photo():
    answer = analysis_json(SQUAT)
    del answer["photoProblems"]
    assert "needs repair" in result_text(Analysis.from_json(answer)).body


def test_time_in_the_queue_is_told_apart():
    timings = {"queue": 2400.0, "rail": 0, "defects": 0, "total": 2500.0}
    assert "100 ms on the server, after 2.4 s behind other photos" in text_for(SQUAT, timingsMs=timings).how
    assert "behind" not in text_for(SQUAT).how


def test_findings_for_people_who_cannot_see_the_photo():
    analysis = Analysis.from_json(analysis_json(SQUAT))
    assert describe_findings(analysis.detections) == "Squat, High, model score 74%, in the centre."


def test_saved_text_repeats_what_the_server_stored():
    assert saved_text(Defect.from_json(defect_json())) == (
        "Defect saved at 36.75000, 3.06000, line DZ-04. To correct it, open Records."
    )
    assert saved_text(Defect.from_json(defect_json(kind="joint"))).startswith("Joint saved")
    assert saved_text(Defect.from_json(defect_json(samePhoto=[{}, {}]))).startswith("3 findings saved at 36.75000")


# Times are shown in the time zone of the computer.
TIME = r"2026-12-2[123] \d\d:\d\d"


def test_a_record_in_the_list():
    defect = Defect.from_json(defect_json(status="in-progress"))
    assert re.fullmatch(r"Squat, in progress\nLine DZ-04, 2026-12-2[123]", item_text(defect))
    nowhere = {"lat": 36.75, "lng": 3.06, "trackId": "", "kmMarker": None}
    assert "\n36.75000, 3.06000, " in item_text(Defect.from_json(defect_json(location=nowhere)))


def test_search_looks_for_every_word():
    defect = Defect.from_json(defect_json())
    assert all(matches(defect, text) for text in ["", "  ", "squat dz-04", "PENDING", "sam high", "36.75"])
    assert not matches(defect, "squat DZ-05")


def test_what_is_said_about_a_record():
    about = record_text(Record.from_json(defect_json(photoTakenAt="2026-12-21T12:00:00Z", description="Loose bolt")))
    assert re.fullmatch(rf"Model score 74%\.\nSaved {TIME} by Sam\.\nPhoto taken {TIME}\.\nNote: Loose bolt", about)
    by_a_person = Record.from_json(defect_json(confidence=None, detectionIndex=None))
    assert record_text(by_a_person).startswith("Reported by a person. The model did not find it.")
    assert by_a_person.detection is None


def test_history():
    def text(**changes):
        what, who = change_text(Change.from_json(change_json(**changes))).split("\n")
        assert re.fullmatch(f"Sam, {TIME}", who)
        return what

    old = {"lat": 1, "lng": 2.5, "trackId": "DZ-04", "kmMarker": 12}
    assert text(status="false-alarm") == "False alarm"
    assert text(event="place", previousLocation=old) == "Place corrected, was line DZ-04, km 12, 1.00000, 2.50000"
    assert text(event="severity", previousValue="high", newValue="low") == "Severity changed from High to Monitor"
    assert text(event="team", newValue="Team 2") == "Team changed from no team to Team 2"
    assert text(event="date", previousValue="2026-12-24T12:00:00+00:00") == (
        "Planned date changed from 2026-12-24 to no date"
    )


def test_what_a_correction_did():
    def text(before=None, **after):
        return corrected_text(Defect.from_json(defect_json(**(before or {}))), Defect.from_json(defect_json(**after)))

    there = {"lat": 35, "lng": 1, "trackId": "", "kmMarker": None}
    assert text(location=there, severity="critical") == (
        "Place corrected to 35.00000, 1.00000. Severity changed to Critical."
    )
    assert text(status="false-alarm") == "Marked as false alarm."
    assert text({"status": "false-alarm", "kind": "joint"}, kind="joint") == "Joint reopened."


def test_two_boxes_on_one_spot():
    assert same_spot((0, 0, 1, 1), (0.2, 0.2, 0.4, 0.4))
    assert not same_spot((0, 0, 0.2, 0.2), (0.15, 0, 0.5, 0.2))
    assert not same_spot((0, 0, 0.2, 0.2), (0.5, 0.5, 0.7, 0.7))


def test_waits():
    assert [wait(s) for s in (1, 45, 101, 3600, 36_000)] == [
        "1 second",
        "45 seconds",
        "2 minutes",
        "60 minutes",
        "10 hours",
    ]
