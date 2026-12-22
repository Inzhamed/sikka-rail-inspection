"""Logs as JSON lines: easy to filter in any hosting dashboard, and free of personal data."""

import json
import logging
import sys
import traceback
from datetime import UTC, datetime

# The last calls before the error. The ones before them are the web framework, the same every time.
MAX_FRAMES = 8


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        line = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "level": record.levelname.lower(),
            "logger": record.name,
            "message": record.getMessage(),
            **getattr(record, "fields", {}),
        }
        if record.exc_info and record.exc_info[0]:
            kind, _, trace = record.exc_info
            # The exception's own text is left out: database errors quote the values they reject,
            # such as an email address.
            line["error"] = kind.__name__
            line["trace"] = "".join(traceback.format_tb(trace, limit=-MAX_FRAMES))
        return json.dumps(line, ensure_ascii=False)


def setup_logging() -> None:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    for name in ("sikka", "uvicorn"):
        logger = logging.getLogger(name)
        logger.handlers = [handler]
        logger.setLevel(logging.INFO)
    # Replaced by RequestLogMiddleware: uvicorn's version prints visitors' IP addresses.
    access = logging.getLogger("uvicorn.access")
    access.handlers = []
    access.propagate = False
