"""What each model class means for maintenance teams.

The defect model only names what it sees; severity is a maintenance decision and
lives here so it can be changed in one place. Technicians can still override the
severity of any saved defect from the dashboard.
"""

from typing import Literal

Severity = Literal["low", "medium", "high", "critical"]

SEVERITY_ORDER: dict[str, int] = {"low": 0, "medium": 1, "high": 2, "critical": 3}

CLASS_INFO: dict[str, dict] = {
    "Healthy": {
        "display": "Healthy rail",
        "severity": None,
        "color": "#22c55e",
        "description": "No defect visible on the rail head.",
    },
    "Joint": {
        "display": "Rail joint",
        "severity": "low",
        "color": "#3b82f6",
        "description": "Bolted joint between two rails, a weak point that needs regular monitoring.",
    },
    "SSquats": {
        # The dataset does not define this label; "large-area squat damage" is what its
        # annotations show (boxes cover ~2/3 of the image vs ~1/10 for Squats).
        "display": "Squat cluster",
        "severity": "medium",
        "color": "#f97316",
        "description": (
            'Squat-type damage covering a large part of the running surface (labelled "SSquats" in the dataset).'
        ),
    },
    "Squats": {
        "display": "Squat",
        "severity": "high",
        "color": "#ef4444",
        "description": (
            "Localised rolling-contact-fatigue depression on the running surface that can grow into a rail break."
        ),
    },
}


def is_defect(label: str) -> bool:
    return CLASS_INFO.get(label, {}).get("severity") is not None


def severity_for(label: str) -> Severity | None:
    return CLASS_INFO.get(label, {}).get("severity")


def choose_primary(detections: list[dict]) -> dict | None:
    """The most severe defect in an image (ties broken by confidence), or None if there is none."""
    defects = [d for d in detections if is_defect(d["label"])]
    if not defects:
        return None
    return max(defects, key=lambda d: (SEVERITY_ORDER[severity_for(d["label"])], d["confidence"]))
