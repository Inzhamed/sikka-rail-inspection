"""The sentences the app shows. Same terms as frontend/src/content/ui.ts and docs/brand.md."""

from __future__ import annotations

from dataclasses import dataclass

from sikka_inspector.api import (
    Analysis,
    ApiError,
    Box,
    Defect,
    Detection,
    NotSikka,
    PhotoProblem,
    ServerTooSlow,
    ServerUnreachable,
    Severity,
)
from sikka_inspector.jobs import Failure, JobRunner, Kind, Waiting

# "low" is only used for joints, which are not damage.
SEVERITY: dict[Severity, str] = {"critical": "Critical", "high": "High", "medium": "Medium", "low": "Monitor"}

OFFLINE = "No connection to the server. Check your connection and retry."
STARTING = "The server is not answering yet. It may be starting, which can take a minute."


def plural(count: int, one: str) -> str:
    return f"{count} {one}" if count == 1 else f"{count} {one}s"


def wait(seconds: int) -> str:
    if seconds < 100:
        return plural(seconds, "second")
    minutes = -(-seconds // 60)
    return plural(minutes, "minute") if minutes < 90 else plural(round(minutes / 60), "hour")


def percent(share: float) -> str:
    return f"{share * 100:.0f}%"


# --- results ---------------------------------------------------------------------------


@dataclass(frozen=True)
class ResultText:
    title: str
    body: str
    how: str


def result_text(analysis: Analysis) -> ResultText:
    name = analysis.primary.name if analysis.primary else ""
    title, body = {
        "damage": (f"{name} found", "Damage that needs repair. Check the photo yourself before you plan work."),
        "joint": ("Rail joint found", "Joints are a normal part of the track. Check it regularly."),
        "healthy": (
            "No damage found in this photo",
            "There is nothing to save. The model can miss damage, so trust your eyes if you see some.",
        ),
        "nothing_found": ("No rail surface recognised", "Take the photo from above, closer to the rail head."),
    }[analysis.verdict]
    if warning := photo_warning(analysis.photo_problems):
        advice = f"{warning} Take a better one if you can."
        # "Found" and "needs repair" are too much to say about damage in a photo where the model invents some.
        if analysis.verdict == "damage" and "noisy" in analysis.photo_problems:
            title, body = f"Possible {name.lower()}", advice
        else:
            body = f"{advice} {body}"
    return ResultText(title, body, f"{_rail(analysis)} {_timing(analysis)}")


_PROBLEMS: dict[PhotoProblem, str] = {
    "noisy": "grainy",
    "blurred": "blurred",
    "dark": "very dark",
    "overexposed": "overexposed",
}


def photo_warning(problems: tuple[PhotoProblem, ...]) -> str:
    """What is wrong with a photo and what that does to the result, or nothing."""
    if not problems:
        return ""
    text = f"The photo is {' and '.join(_PROBLEMS[problem] for problem in problems)}."
    if "noisy" in problems:
        text += " In grainy photos the model often sees damage that is not there."
    if set(problems) - {"noisy"}:
        text += " The model can miss damage in it."
    return text


def _rail(analysis: Analysis) -> str:
    if analysis.rail_detection == "skipped":
        return "The whole photo was used, without a rail crop."
    if analysis.rail_detection == "no_rail":
        return (
            "Nothing in the photo looked like the surface of a rail, so the model did not look for damage. "
            "If this is a rail, set the rail crop to Always and inspect it again."
        )
    if analysis.rail_detection == "not_found":
        return "No rail was found, so the whole photo was used."
    if analysis.rotated:
        return "The rail (dashed outline) was found, cropped out and turned upright."
    return "The rail (dashed outline) was found and cropped out."


def _timing(analysis: Analysis) -> str:
    text = f"{analysis.total_ms - analysis.queue_ms:.0f} ms on the server"
    if analysis.queue_ms >= 100:
        text += f", after {analysis.queue_ms / 1000:.1f} s behind other photos"
    return f"{text}."


def finding_text(detection: Detection) -> str:
    severity = f"{SEVERITY[detection.severity]}, " if detection.severity else ""
    return f"{detection.name}, {severity}model score {percent(detection.confidence)}"


def describe_position(box: Box) -> str:
    """Where a box is in the photo, for people who cannot see it."""
    x1, y1, x2, y2 = box
    if (x2 - x1) * (y2 - y1) > 0.6:
        return "most of the photo"

    def third(value: float, names: tuple[str, str, str]) -> str:
        return names[min(2, int(value * 3))]

    vertical = third((y1 + y2) / 2, ("top", "middle", "bottom"))
    horizontal = third((x1 + x2) / 2, ("left", "centre", "right"))
    return "the centre" if (vertical, horizontal) == ("middle", "centre") else f"the {vertical} {horizontal}"


def same_spot(box: Box, other: Box) -> bool:
    """True when half of the smaller box lies in the other one: often two names for one thing."""
    width = min(box[2], other[2]) - max(box[0], other[0])
    height = min(box[3], other[3]) - max(box[1], other[1])
    smaller = min((x2 - x1) * (y2 - y1) for x1, y1, x2, y2 in (box, other))
    return width > 0 and height > 0 and width * height >= smaller / 2


def describe_findings(analysis: Analysis) -> str:
    return " ".join(f"{finding_text(d)}, in {describe_position(d.box)}." for d in analysis.detections)


def saved_text(defect: Defect) -> str:
    """Repeats the place the server stored, which is the first one if the finding was already saved."""
    noun = "Joint" if defect.kind == "joint" else "Defect"
    if defect.from_photo > 1:
        noun = plural(defect.from_photo, "finding")
    place = f"{defect.place.lat:.5f}, {defect.place.lng:.5f}"
    if defect.place.track:
        place += f", line {defect.place.track}"
    demo = " Demo records are kept for a limited time." if defect.is_demo else ""
    return f"{noun} saved at {place}.{demo}"


# --- progress and errors ------------------------------------------------------------------

_BUSY = {
    Kind.CONNECT: "Connecting to the server",
    Kind.SIGN_IN: "Signing in",
    Kind.START_DEMO: "Starting the demo",
    Kind.INSPECT: "Inspecting the photo",
    Kind.SAVE: "Saving",
}
_NEXT = {
    Kind.CONNECT: "",
    Kind.SIGN_IN: " You will be signed in as soon as it is ready.",
    Kind.START_DEMO: " The demo opens as soon as it is ready.",
    Kind.INSPECT: " Your photo is next and will be inspected as soon as it is ready.",
    Kind.SAVE: " This finding will be saved as soon as it is ready.",
}
_FAILED = {
    Kind.CONNECT: "",
    Kind.SIGN_IN: "",
    Kind.START_DEMO: "The demo did not start. ",
    Kind.INSPECT: "The photo was not inspected. ",
    Kind.SAVE: "The finding was not saved. ",
}


def job_text(jobs: JobRunner) -> str:
    """What is happening or what went wrong, or nothing."""
    if jobs.failure:
        return failure_text(jobs.failure, jobs.clock())
    if jobs.job is None:
        return ""
    if jobs.waiting is Waiting.FOR_SIGN_IN:
        return "Your session ended. Sign in to continue."
    if jobs.server_silent:
        return STARTING + _NEXT[jobs.job.kind]
    busy = _BUSY[jobs.job.kind]
    return f"{busy}, {plural(jobs.seconds, 'second')} so far." if jobs.seconds >= 5 else f"{busy}."


def failure_text(failure: Failure, now: float) -> str:
    return _FAILED[failure.kind] + _reason(failure.kind, failure.error, failure.seconds_left(now))


def _reason(kind: Kind, error: ApiError, seconds_left: int) -> str:
    if isinstance(error, NotSikka):
        return "There is no Sikka server at this address. Check it and try again."
    if isinstance(error, ServerUnreachable):
        return OFFLINE
    if isinstance(error, ServerTooSlow):
        return "The server took too long to answer. Try again."
    if error.retry_after is not None:
        again = f"Try again in {wait(seconds_left)}." if seconds_left else "You can try again now."
        return f"{_wait_reason(kind, error)} {again}"
    match kind, error.status:
        case Kind.SIGN_IN, 401:
            return "This email and password don't match. Check both and try again."
        case Kind.START_DEMO, 404:
            return "The demo is switched off on this server."
        case Kind.SAVE, 404:
            return "This result is too old to save. Inspect the photo again, it is still here."
        case _, 401:
            return "Sign in to continue."
        case _, 413:
            return "This photo is too large for the server. Choose a smaller one."
        case _, 415:
            return "This file is not a JPG, PNG or WebP photo. Choose another photo."
    if error.detail:
        return error.detail if error.detail.endswith((".", "!", "?")) else f"{error.detail}."
    return "Something went wrong on the server. Try again."


def _wait_reason(kind: Kind, error: ApiError) -> str:
    if error.status == 429:
        if kind is not Kind.INSPECT:
            return "Too many attempts."
        # The hourly limit never asks for more than an hour. The daily one is shared by all visitors.
        if error.retry_after > 3600:
            return "The demo has reached its photo limit for today."
        return "You have used all the photos allowed per hour."
    if kind is Kind.INSPECT:
        return "The server is busy with other photos. Your photo is still here."
    return "The server is busy."
