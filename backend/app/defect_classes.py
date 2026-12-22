"""What each model class means for maintenance teams.

The defect model only names what it sees; severity is a maintenance decision and
lives here so it can be changed in one place. Technicians can still override the
severity of any saved defect.
"""

from typing import Literal, TypedDict

Severity = Literal["low", "medium", "high", "critical"]
ClassKind = Literal["damage", "joint", "healthy"]

SEVERITY_ORDER: dict[str, int] = {"low": 0, "medium": 1, "high": 2, "critical": 3}


class ClassInfo(TypedDict):
    display: str
    kind: ClassKind
    severity: Severity | None
    description: str


CLASS_INFO: dict[str, ClassInfo] = {
    "Healthy": {
        "display": "Healthy rail",
        "kind": "healthy",
        "severity": None,
        "description": "No damage visible on the rail head.",
    },
    "Joint": {
        "display": "Rail joint",
        "kind": "joint",
        "severity": "low",
        "description": "The bolted gap between two rails. A normal part of the track, and a point to check regularly.",
    },
    "SSquats": {
        # The dataset does not define this label; "large-area squat damage" is what its
        # annotations show (boxes cover ~2/3 of the image vs ~1/10 for Squats).
        "display": "Squat cluster",
        "kind": "damage",
        "severity": "medium",
        "description": "Squat damage spread over a large part of the running surface.",
    },
    "Squats": {
        "display": "Squat",
        "kind": "damage",
        "severity": "high",
        "description": (
            "A small depression in the running surface, caused by repeated wheel contact. It can grow into a crack."
        ),
    },
}


def severity_for(label: str) -> Severity | None:
    return CLASS_INFO[label]["severity"] if label in CLASS_INFO else None


def choose_primary(detections: list[dict]) -> dict | None:
    """The most severe finding in a photo (ties broken by confidence), or None if there is nothing to report."""
    findings = [d for d in detections if severity_for(d["label"])]
    if not findings:
        return None
    return max(findings, key=lambda d: (SEVERITY_ORDER[severity_for(d["label"])], d["confidence"]))


def verdict_for(detections: list[dict]) -> str:
    primary = choose_primary(detections)
    if primary:
        return CLASS_INFO[primary["label"]]["kind"]
    return "healthy" if any(d["label"] == "Healthy" for d in detections) else "nothing_found"
