"""One inspection at a time, with a short waiting line.

Decoding and inference use most of the memory and CPU of a small server, so running two
at once is what would bring it down. A single worker thread makes that impossible.
"""

import asyncio
import threading
import time
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from typing import TypeVar

T = TypeVar("T")


class QueueFull(Exception):
    pass


class InferenceQueue:
    def __init__(self, max_waiting: int) -> None:
        self._capacity = max_waiting + 1  # the running job, plus those waiting
        self._pending = 0
        self._lock = threading.Lock()
        self._worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="inference")

    @property
    def full(self) -> bool:
        return self._pending >= self._capacity

    async def run(self, job: Callable[[], T]) -> tuple[T, float]:
        """Run ``job`` in the worker thread; returns its result and the milliseconds spent waiting."""
        with self._lock:
            if self.full:
                raise QueueFull
            self._pending += 1
        queued = time.perf_counter()

        def timed() -> tuple[T, float]:
            waited = (time.perf_counter() - queued) * 1000
            return job(), round(waited, 1)

        future = self._worker.submit(timed)
        # Counted down when the job really ends, not when a disconnected client stops waiting for it.
        future.add_done_callback(self._finished)
        return await asyncio.wrap_future(future)

    def _finished(self, _: Future) -> None:
        with self._lock:
            self._pending -= 1

    def close(self) -> None:
        self._worker.shutdown(wait=False, cancel_futures=True)
