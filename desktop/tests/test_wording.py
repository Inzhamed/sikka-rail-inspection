from conftest import HEALTHY, JOINT, SQUAT, analysis_json, defect_json
from sikka_inspector.api import Analysis, Defect
from sikka_inspector.wording import describe_findings, result_text, same_spot, saved_text, wait


def text_for(*detections, **changes):
    return result_text(Analysis.from_json(analysis_json(*detections, **changes)))


def test_verdicts():
    assert text_for(SQUAT).title == "Squat found"
    joint = text_for(JOINT, verdict="joint")
    assert f"{joint.title}. {joint.body}" == (
        "Rail joint found. Joints are a normal part of the track. Check it regularly."
    )
    assert "nothing to save" in text_for(HEALTHY, verdict="healthy").body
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
    assert "nothing to save" in dark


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
    assert describe_findings(analysis) == "Squat, High, model score 74%, in the centre."


def test_saved_text_repeats_what_the_server_stored():
    assert saved_text(Defect.from_json(defect_json())) == "Defect saved at 36.75000, 3.06000, line DZ-04."
    assert saved_text(Defect.from_json(defect_json(kind="joint"))).startswith("Joint saved")
    assert saved_text(Defect.from_json(defect_json(samePhoto=[{}, {}]))).startswith("3 findings saved at 36.75000")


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
