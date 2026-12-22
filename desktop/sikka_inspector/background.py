"""Runs blocking calls off the user interface thread."""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from contextlib import suppress
from functools import partial
from typing import Any

from PySide6.QtCore import QObject, Signal, Slot

from sikka_inspector.api import ApiError
from sikka_inspector.jobs import Finished


class BackgroundRunner(QObject):
    """Lives on the interface thread, so the queued signal brings every answer back to it."""

    _ready = Signal(object)

    def __init__(self, parent: QObject | None = None) -> None:
        super().__init__(parent)
        self._ready.connect(self._deliver)

    def __call__(self, work: Callable[[], Any], finished: Finished) -> None:
        # Daemon threads, so closing the window does not wait for a photo in the queue.
        threading.Thread(target=self._work, args=(work, finished), daemon=True).start()

    def _work(self, work: Callable[[], Any], finished: Finished) -> None:
        try:
            answer = partial(finished, work(), None)
        except ApiError as error:
            answer = partial(finished, None, error)
        except Exception:
            logging.exception("Unexpected error in a background call")
            answer = partial(finished, None, ApiError(None, "Something went wrong in the app. Try again"))
        with suppress(RuntimeError):  # the window was closed in the meantime
            self._ready.emit(answer)

    @Slot(object)
    def _deliver(self, answer: Callable[[], None]) -> None:
        answer()
