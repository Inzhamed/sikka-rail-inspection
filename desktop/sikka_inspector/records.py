"""What the records window is doing: the list, the open record and its corrections. No widgets here."""

from __future__ import annotations

import time
from collections.abc import Callable

from sikka_inspector.api import ApiError, Defect, Place, Record, RecordList, Severity, SikkaClient, Status
from sikka_inspector.jobs import Job, JobRunner, Kind, Run
from sikka_inspector.wording import CHANGED_BY_SOMEONE, corrected_text, is_limit


class Records:
    def __init__(
        self,
        client: SikkaClient,
        run: Run,
        changed: Callable[[], None] = lambda: None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.client = client
        # None until the first list has arrived.
        self.items: tuple[Defect, ...] | None = None
        self.is_cut_short = False
        self.wanted: str | None = None
        self.record: Record | None = None
        self.picture = b""
        # What happened last, once it is done.
        self.news = ""
        self.jobs = JobRunner(run, client.health, lambda: self.changed(), clock)
        self.changed = changed

    @property
    def is_correcting(self) -> bool:
        """Also true while the correction waits for the server or for a new sign-in."""
        return self.jobs.job is not None and self.jobs.job.kind is Kind.CORRECT

    @property
    def can_correct(self) -> bool:
        return self.record is not None and self.jobs.job is None

    def load(self, wanted: str | None = None) -> None:
        """Get the list, then the record to show again or first."""
        self.wanted = wanted or self.wanted
        self.news = ""
        self.jobs.start(Job(Kind.LIST_RECORDS, self.client.records, self._listed))

    def _listed(self, page: RecordList) -> None:
        # Sample records are the same for everybody, so nobody can correct them.
        self.items = tuple(item for item in page.items if item.can_edit)
        self.is_cut_short = page.total > len(page.items)
        if self.wanted:
            self.open(self.wanted)

    def open(self, record_id: str) -> None:
        self.news = ""
        self._open(record_id)

    def _open(self, record_id: str) -> None:
        self.wanted, self.record, self.picture = record_id, None, b""
        self.jobs.start(Job(Kind.OPEN_RECORD, lambda: self._fetch(record_id), self._opened, self._open_failed))

    def _fetch(self, record_id: str) -> tuple[Record, bytes]:
        record = self.client.record(record_id)
        try:
            return record, self.client.image(record.photo_id)
        except ApiError as error:
            # A record without its photo can still be corrected.
            if error.status == 404:
                return record, b""
            raise

    def _opened(self, answer: tuple[Record, bytes]) -> None:
        self.record, self.picture = answer
        self._replace_item(self.record.defect)

    def _open_failed(self, error: ApiError) -> None:
        if error.status == 404:
            self._forget()

    def correct(self, place: Place | None = None, severity: Severity | None = None) -> None:
        if self.can_correct and (place or severity):
            self._change(place=place, severity=severity)

    def set_status(self, status: Status) -> None:
        if self.can_correct:
            self._change(status=status)

    def _change(self, **changes: Place | str | None) -> None:
        seen = self.record.defect
        self.news = ""

        def done(record: Record) -> None:
            self.record = record
            self._replace_item(record.defect)
            self.news = corrected_text(seen, record.defect)

        self.jobs.start(Job(Kind.CORRECT, lambda: self.client.correct(seen, **changes), done, self._not_corrected))

    def _not_corrected(self, error: ApiError) -> None:
        if error.status == 404:
            self._forget()
        elif error.status == 409 and not is_limit(error):
            # A colleague was faster. Show what they did, next to the sentence that says so.
            self._open(self.wanted)
            self.news = CHANGED_BY_SOMEONE

    def _forget(self) -> None:
        """The open record has been deleted, or it was a demo record and its time is over."""
        self.items = tuple(item for item in self.items or () if item.id != self.wanted)
        self.record, self.wanted, self.picture = None, None, b""

    def _replace_item(self, defect: Defect) -> None:
        self.items = tuple(defect if item.id == defect.id else item for item in self.items or ())
