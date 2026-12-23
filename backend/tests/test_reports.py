"""Correcting a report after it was filed."""

from concurrent.futures import ThreadPoolExecutor

import pytest

from app.seed import refresh_samples
from tests.conftest import demo_headers, needs_mongo, save_defect

FILED = {"title": "Squat repair", "technician": "Team A", "action": "Ground 40 cm", "timeRequired": "3 hours"}


def file_report(client, headers) -> dict:
    defect = save_defect(client, headers)
    response = client.post("/api/reports", headers=headers, json={"defectId": defect["id"], **FILED})
    assert response.status_code == 201
    return response.json()


def correct(client, headers, report, seen=0, **changes):
    return client.patch(f"/api/reports/{report['id']}", headers=headers, json={"seenCorrections": seen, **changes})


def test_a_correction_keeps_what_the_report_said(client, tech_headers, admin_headers):
    report = file_report(client, tech_headers)
    assert (report["corrections"], report["canEdit"]) == ([], True)

    corrected = correct(client, admin_headers, report, action=" Ground 60 cm ", timeRequired="", title=FILED["title"])
    assert corrected.status_code == 200
    body = corrected.json()
    assert (body["action"], body["timeRequired"], body["title"]) == ("Ground 60 cm", "", "Squat repair")
    assert (body["createdBy"], body["createdAt"]) == (report["createdBy"], report["createdAt"])
    [entry] = body["corrections"]
    assert entry["changedBy"] == "Admin"
    # Only what was corrected: the title was sent, but it is the same.
    assert {k: v for k, v in entry["previous"].items() if v is not None} == {
        "action": "Ground 40 cm",
        "timeRequired": "3 hours",
    }
    assert client.get("/api/reports", headers=tech_headers).json() == [body]


def test_a_correction_does_not_undo_a_colleagues(client, tech_headers, admin_headers):
    report = file_report(client, tech_headers)
    theirs = correct(client, admin_headers, report, action="Replaced the rail").json()

    assert correct(client, tech_headers, report, action="Ground 60 cm").status_code == 409
    assert client.get("/api/reports", headers=tech_headers).json() == [theirs]
    # A request that arrives twice is not a second correction.
    assert correct(client, admin_headers, report, action="Replaced the rail").json() == theirs
    assert correct(client, tech_headers, report, seen=1, action="Ground 60 cm").status_code == 200


@pytest.mark.parametrize("wrong", [{"title": " "}, {"technician": ""}, {"action": "x" * 2001}, {"seenCorrections": -1}])
def test_a_correction_follows_the_rules_of_a_report(client, tech_headers, wrong):
    report = file_report(client, tech_headers)
    assert correct(client, tech_headers, report, **{"action": "Other", **wrong}).status_code == 422
    assert client.get("/api/reports", headers=tech_headers).json() == [report]


def test_who_can_correct_a_report(client, db, tech_headers, admin_headers):
    refresh_samples(db)
    alice, bob = demo_headers(client), demo_headers(client)
    hers = file_report(client, alice)
    for headers in (bob, tech_headers, admin_headers):
        assert correct(client, headers, hers, action="Other").status_code == 404
    listed = client.get("/api/reports", headers=alice).json()
    assert [report["id"] for report in listed if report["canEdit"]] == [hers["id"]]
    sample = next(report for report in listed if not report["canEdit"])
    for headers in (alice, tech_headers, admin_headers):
        assert correct(client, headers, sample, action="Other").status_code == 403

    # And a visitor of the demo not without end.
    answers = [correct(client, alice, hers, seen=n, action=f"Version {n}").status_code for n in range(6)]
    assert answers == [200] * 5 + [409]


def test_a_report_that_does_not_exist(client, tech_headers):
    for wrong in ("0" * 24, "nonsense"):
        assert correct(client, tech_headers, {"id": wrong}, action="x").status_code == 404


@needs_mongo
def test_one_of_many_corrections_at_once_is_saved(client, tech_headers):
    report = file_report(client, tech_headers)
    with ThreadPoolExecutor(8) as pool:
        jobs = [pool.submit(correct, client, tech_headers, report, action=f"Version {n}") for n in range(8)]
        codes = sorted(job.result().status_code for job in jobs)
    assert codes == [200] + [409] * 7
