"""One server call at a time, and what to do when it cannot finish yet.

A call can stop for two reasons that are nobody's mistake: the server is asleep, or the session has
ended. The job is then kept, and starts again by itself once the server answers or the user has
signed in. Each reason is waited for once per job, so nothing repeats forever.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass, replace
from enum import Enum, auto
from functools import partial
from math import ceil
from typing import Any

from sikka_inspector.api import ApiError, NotSikka, ServerUnreachable, SessionEnded

# run(work, finished): calls work() somewhere, then finished(result, None) or finished(None, error)
# on the thread that owns the JobRunner.
Finished = Callable[[Any, ApiError | None], None]
Run = Callable[[Callable[[], Any], Finished], None]

# A free server needs about a minute to wake up.
GIVE_UP_AFTER = 90
CHECK_EVERY = 3
# A call that takes longer than this is accompanied by health checks, to tell "busy" from "asleep".
SLOW_AFTER = 4


class Kind(Enum):
    CONNECT = auto()
    SIGN_IN = auto()
    START_DEMO = auto()
    INSPECT = auto()
    SAVE = auto()
    LIST_RECORDS = auto()
    OPEN_RECORD = auto()
    CORRECT = auto()


class Waiting(Enum):
    FOR_SERVER = auto()
    FOR_SIGN_IN = auto()


@dataclass(frozen=True, eq=False)  # compared by identity: every start is a new job
class Job:
    kind: Kind
    work: Callable[[], Any]
    done: Callable[[Any], None]
    failed: Callable[[ApiError], None] = lambda error: None
    waited: frozenset[Waiting] = frozenset()


@dataclass(frozen=True)
class Failure:
    kind: Kind
    error: ApiError
    at: float

    def seconds_left(self, now: float) -> int:
        """What is left of the wait the server asked for."""
        return max(0, ceil(self.at + (self.error.retry_after or 0) - now))


class JobRunner:
    def __init__(
        self,
        run: Run,
        health: Callable[[], None],
        changed: Callable[[], None],
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._run, self._health, self._changed, self.clock = run, health, changed, clock
        self.job: Job | None = None
        self.waiting: Waiting | None = None
        self.failure: Failure | None = None
        # True while the server leaves both the job and the health check unanswered.
        self.server_silent = False
        self._reason: ApiError | None = None
        self._since = 0.0
        self._next_check = 0.0
        self._checking = False

    @property
    def seconds(self) -> int:
        """How long the current job has been running or waiting."""
        return int(self.clock() - self._since) if self.job else 0

    def start(self, job: Job) -> None:
        self.job, self.waiting, self.failure = job, None, None
        self.server_silent = False
        self._since = self.clock()
        self._next_check = self._since + SLOW_AFTER
        self._run(job.work, partial(self._finished, job))
        self._changed()

    def cancel(self) -> None:
        """Forget the current job. If its answer still comes, it is dropped."""
        self.job = self.waiting = self.failure = None
        self.server_silent = False

    def resume(self) -> None:
        if self.job and self.waiting:
            self.start(replace(self.job, waited=self.job.waited | {self.waiting}))

    def give_up(self) -> None:
        if self.waiting and self._reason:
            self._fail(self._reason)

    def tick(self) -> None:
        """Call about once a second."""
        now = self.clock()
        if self.waiting is Waiting.FOR_SERVER and now - self._since > GIVE_UP_AFTER:
            self.give_up()
        elif self.job and self.waiting is not Waiting.FOR_SIGN_IN and not self._checking and now >= self._next_check:
            self._checking = True
            self._run(self._health, partial(self._checked, self.job))

    def _finished(self, job: Job, result: Any, error: ApiError | None) -> None:
        # An answer to a job that was replaced or cancelled belongs to another photo.
        if job is not self.job:
            return
        if error is None:
            self.job = None
            self.server_silent = False
            job.done(result)
            self._changed()
            return
        waiting = _worth_waiting(error)
        if waiting is None or waiting in job.waited:
            self._fail(error)
            return
        self.waiting, self._reason = waiting, error
        self._since = self._next_check = self.clock()
        self.server_silent = waiting is Waiting.FOR_SERVER
        self._changed()

    def _checked(self, job: Job, _: None, error: ApiError | None) -> None:
        self._checking = False
        if job is not self.job:
            return
        self._next_check = self.clock() + CHECK_EVERY
        self.server_silent = isinstance(error, ServerUnreachable)
        if self.waiting is Waiting.FOR_SERVER:
            if error is None:
                self.resume()
                return
            if isinstance(error, NotSikka):
                self._fail(error)
                return
        self._changed()

    def _fail(self, error: ApiError) -> None:
        job, self.job, self.waiting, self.server_silent = self.job, None, None, False
        self.failure = Failure(job.kind, error, self.clock())
        job.failed(error)
        self._changed()


def _worth_waiting(error: ApiError) -> Waiting | None:
    if isinstance(error, ServerUnreachable):
        return Waiting.FOR_SERVER
    return Waiting.FOR_SIGN_IN if isinstance(error, SessionEnded) else None
