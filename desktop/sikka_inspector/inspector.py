"""What the main window is doing: which photo, which result, what can be done next. No widgets here."""

from __future__ import annotations

import time
from collections.abc import Callable, Sequence

from sikka_inspector.api import Analysis, ApiError, Defect, Photo, Place, SikkaClient
from sikka_inspector.jobs import Job, JobRunner, Kind, Run


class Inspector:
    def __init__(
        self,
        client: SikkaClient,
        run: Run,
        changed: Callable[[], None] = lambda: None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.client = client
        self.photo: Photo | None = None
        self.analysis: Analysis | None = None
        self.defect: Defect | None = None
        self.jobs = JobRunner(run, client.health, lambda: self.changed(), clock)
        self.changed = changed

    def open(self, photo: Photo) -> None:
        # Cancelling first means no answer about the previous photo can reach this one.
        self.jobs.cancel()
        self.photo, self.analysis, self.defect = photo, None, None
        self.changed()

    @property
    def can_inspect(self) -> bool:
        return self.photo is not None and self.jobs.job is None

    def inspect(self, rail_crop: str = "auto") -> None:
        if not self.can_inspect:
            return
        photo = self.photo
        self.jobs.start(Job(Kind.INSPECT, lambda: self.client.inspect(photo, rail_crop), self._inspected))

    def _inspected(self, analysis: Analysis) -> None:
        self.analysis, self.defect = analysis, None

    @property
    def can_save(self) -> bool:
        """Healthy rail and empty results are not findings, and a photo is saved once."""
        return (
            self.analysis is not None and self.analysis.can_be_saved and self.defect is None and self.jobs.job is None
        )

    @property
    def is_saving(self) -> bool:
        """Also true while the save waits for the server or for a new sign-in."""
        return self.jobs.job is not None and self.jobs.job.kind is Kind.SAVE

    def save(self, place: Place, note: str = "", findings: Sequence[int] = ()) -> None:
        if not self.can_save:
            return
        analysis_id = self.analysis.id
        findings = tuple(findings)
        self.jobs.start(
            Job(
                Kind.SAVE,
                lambda: self.client.save_defect(analysis_id, place, note, findings),
                self._saved,
                self._save_failed,
            )
        )

    def _saved(self, defect: Defect) -> None:
        self.defect = defect

    def _save_failed(self, error: ApiError) -> None:
        # The server keeps an unsaved result for an hour, and only for the session that made it.
        if error.status == 404:
            self.analysis = None
