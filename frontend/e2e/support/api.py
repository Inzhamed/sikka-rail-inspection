"""Runs the real API for the browser tests (started by api.ts, not by hand).

    python api.py <port>

Settings come from environment variables only, never from backend/.env. The server stops when its standard input
closes and then drops its database. A killed test run on Windows takes this process with it, so what such a run left
behind is dropped by a later one.
"""

import sys
import threading
import time

import uvicorn
from pymongo import MongoClient

from app.config import Settings
from app.main import create_app

PREFIX = "sikka_test_e2e_"
"""Followed by the start of the run in seconds, then something random."""
MAX_AGE_SECONDS = 60 * 60

settings = Settings(_env_file=None)
if not settings.mongo_db.startswith(PREFIX):
    sys.exit(f"Refusing to use and then drop {settings.mongo_db!r}: MONGO_DB must start with {PREFIX}")


def drop_leftovers() -> None:
    with MongoClient(settings.mongo_uri, serverSelectionTimeoutMS=5_000) as mongo:
        for name in mongo.list_database_names():
            started = name.removeprefix(PREFIX).split("_")[0]
            if name.startswith(PREFIX) and started.isdigit() and time.time() - int(started) > MAX_AGE_SECONDS:
                mongo.drop_database(name)


drop_leftovers()
app = create_app(settings)
# Every test is a new visitor from this one address. The real limit is tested in backend/tests/test_limits.py.
app.state.demo_login_limiter.limit = 1000
server = uvicorn.Server(
    uvicorn.Config(
        app,
        host="127.0.0.1",
        port=int(sys.argv[1]),
        proxy_headers=False,
        access_log=False,
        # A connection that a browser left open must not keep the database alive.
        timeout_graceful_shutdown=3,
    )
)


def stop_with_parent() -> None:
    sys.stdin.read()
    server.should_exit = True


threading.Thread(target=stop_with_parent, daemon=True).start()
try:
    server.run()
finally:
    if app.state.db is not None:
        app.state.db.client.drop_database(settings.mongo_db)
