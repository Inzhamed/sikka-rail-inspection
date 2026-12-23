"""What each kind of user can see and change."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.db import utcnow
from app.seed import refresh_samples
from tests.conftest import demo_headers, needs_mongo, save_defect


def report_on(client, headers, defect_id, **extra):
    body = {"defectId": defect_id, "title": "Checked", "technician": "Someone", **extra}
    return client.post("/api/reports", headers=headers, json=body)


def listed_ids(client, headers, path) -> set[str]:
    body = client.get(path, headers=headers).json()
    return {item["id"] for item in (body["items"] if isinstance(body, dict) else body)}


@pytest.fixture
def people(client, db, tech_headers):
    """A technician and two demo visitors, each with one defect and one report, next to the sample records."""
    refresh_samples(db)
    everyone = {"staff": tech_headers, "alice": demo_headers(client), "bob": demo_headers(client)}
    return {
        name: {
            "headers": headers,
            "defect": (defect := save_defect(client, headers))["id"],
            "report": report_on(client, headers, defect["id"], markResolved=False).json()["id"],
        }
        for name, headers in everyone.items()
    }


@pytest.mark.parametrize(
    ("viewer", "owner", "visible"),
    [
        ("alice", "alice", True),
        ("alice", "bob", False),
        ("alice", "staff", False),
        ("staff", "alice", False),
        ("staff", "staff", True),
    ],
)
def test_who_sees_whose_records(client, people, viewer, owner, visible):
    headers, theirs = people[viewer]["headers"], people[owner]
    defect_url = f"/api/defects/{theirs['defect']}"

    assert (theirs["defect"] in listed_ids(client, headers, "/api/defects")) == visible
    assert (theirs["report"] in listed_ids(client, headers, "/api/reports")) == visible
    by_defect = listed_ids(client, headers, f"/api/reports?defectId={theirs['defect']}")
    assert by_defect == ({theirs["report"]} if visible else set())

    assert client.get(defect_url, headers=headers).status_code == (200 if visible else 404)
    if not visible:
        # Exactly the answer for a record that does not exist.
        assert client.patch(defect_url, headers=headers, json={"severity": "low"}).status_code == 404
        assert client.post(f"{defect_url}/notes", headers=headers, json={"text": "hi"}).status_code == 404
        assert report_on(client, headers, theirs["defect"]).status_code == 404


def test_totals_do_not_reveal_hidden_records(client, people):
    page = client.get("/api/defects?limit=1", headers=people["alice"]["headers"]).json()
    assert len(page["items"]) == 1
    assert page["total"] == 16 + 1


def test_everyone_sees_sample_records_but_nobody_changes_them(client, db, people, admin_headers):
    sample = db.defects.find_one({"source": "seed"})
    url = f"/api/defects/{sample['_id']}"
    for headers in (people["alice"]["headers"], people["staff"]["headers"], admin_headers):
        detail = client.get(url, headers=headers).json()
        assert detail["canEdit"] is False
        assert detail["description"].startswith("Sample record")
        assert client.patch(url, headers=headers, json={"severity": "low"}).status_code == 403
        assert client.post(f"{url}/notes", headers=headers, json={"text": "hi"}).status_code == 403
        assert report_on(client, headers, str(sample["_id"])).status_code == 403


def test_can_edit_is_true_for_own_and_staff_records(client, people):
    for name in ("alice", "staff"):
        headers, defect_id = people[name]["headers"], people[name]["defect"]
        assert client.get(f"/api/defects/{defect_id}", headers=headers).json()["canEdit"] is True
        items = client.get("/api/defects", headers=headers).json()["items"]
        assert {i["id"] for i in items if i["canEdit"]} == {defect_id}


def test_admins_cannot_delete_a_demo_record_they_cannot_see(client, people, admin_headers):
    assert client.delete(f"/api/defects/{people['alice']['defect']}", headers=admin_headers).status_code == 404


def test_visitors_delete_their_own_records_and_no_others(client, db, people):
    alice, sample = people["alice"], db.defects.find_one({"source": "seed"})
    for defect_id, status in ((people["bob"]["defect"], 404), (people["staff"]["defect"], 404), (sample["_id"], 403)):
        assert client.delete(f"/api/defects/{defect_id}", headers=alice["headers"]).status_code == status
    before = {name: db[name].count_documents({}) for name in ("defects", "reports", "images")}

    assert client.delete(f"/api/defects/{alice['defect']}", headers=alice["headers"]).status_code == 204
    # Their photo, its thumbnail and their report go too, and nothing else.
    after = {name: db[name].count_documents({}) for name in before}
    assert after == {"defects": before["defects"] - 1, "reports": before["reports"] - 1, "images": before["images"] - 2}
    assert client.get(f"/api/defects/{alice['defect']}", headers=alice["headers"]).status_code == 404


def test_expired_records_vanish_before_the_database_removes_them(client, db, people):
    alice = people["alice"]
    detail = client.get(f"/api/defects/{alice['defect']}", headers=alice["headers"]).json()
    past = {"$set": {"expires_at": utcnow() - timedelta(seconds=1)}}
    for collection in (db.defects, db.reports, db.images):
        collection.update_many({"expires_at": {"$exists": True}}, past)

    assert client.get(f"/api/defects/{alice['defect']}", headers=alice["headers"]).status_code == 404
    assert alice["defect"] not in listed_ids(client, alice["headers"], "/api/defects")
    assert alice["report"] not in listed_ids(client, alice["headers"], "/api/reports")
    assert client.get(f"/api/images/{detail['photoId']}").status_code == 404


@needs_mongo
def test_parallel_reports_do_not_pass_the_cap(client, db, people):
    headers, defect_id = people["alice"]["headers"], people["alice"]["defect"]
    with ThreadPoolExecutor(10) as pool:
        jobs = [pool.submit(report_on, client, headers, defect_id, markResolved=False) for _ in range(10)]
        assert sorted(job.result().status_code for job in jobs) == [201] * 2 + [409] * 8
    assert db.reports.count_documents({"defect_id": defect_id}) == 3


def test_demo_notes_and_reports_are_capped(client, people):
    headers, defect_id = people["alice"]["headers"], people["alice"]["defect"]
    notes = [
        client.post(f"/api/defects/{defect_id}/notes", headers=headers, json={"text": "again"}).status_code
        for _ in range(11)
    ]
    assert notes == [201] * 10 + [409]
    reports = [report_on(client, headers, defect_id, markResolved=False).status_code for _ in range(3)]
    assert reports == [201, 201, 409], "one was filed by the fixture"
