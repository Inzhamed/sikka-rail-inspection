"""Who sees which defects and reports. Every read and write path goes through this module.

A demo visitor sees the sample records plus their own; staff see everything except what
demo visitors saved. Sample records are read-only for everybody: they are rewritten every
day, and a change by staff would be visible to the public.
"""

from app.db import not_expired

SAMPLE_SOURCE = "seed"


def visible_to(user: dict) -> dict:
    """MongoDB filter for the ``defects`` and ``reports`` collections."""
    if user["role"] == "demo":
        return {**not_expired(), "$or": [{"source": SAMPLE_SOURCE}, {"created_by.id": str(user["_id"])}]}
    return {**not_expired(), "is_demo": {"$ne": True}}


def can_edit(user: dict, defect: dict) -> bool:
    """Assumes the defect is already visible to the user."""
    if defect["source"] == SAMPLE_SOURCE:
        return False
    return user["role"] != "demo" or defect["created_by"]["id"] == str(user["_id"])
