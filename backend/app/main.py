"""Sikka API.

Run locally with:
    uvicorn app.main:create_app --factory --reload
"""

import asyncio
import logging
from collections.abc import Callable
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pymongo.database import Database
from pymongo.errors import ConnectionFailure, DuplicateKeyError

from app.config import Settings, get_settings
from app.db import connect, ensure_indexes, utcnow
from app.inference.pipeline import InspectionPipeline
from app.inference.queue import InferenceQueue
from app.logs import setup_logging
from app.middleware import BodyLimitMiddleware, RequestLogMiddleware
from app.rate_limit import RateLimiter
from app.routers import analyses, auth, defects, meta, reports, users
from app.schemas import ErrorOut
from app.security import hash_password
from app.seed import refresh_samples

logger = logging.getLogger("sikka")

DATABASE_RETRY_SECONDS = 5
# How long startup waits for the database before accepting requests without it.
DATABASE_GRACE_SECONDS = 5
# Also how soon a failed refresh of the sample records is tried again.
SAMPLE_CHECK_SECONDS = 60


def ensure_admin(db: Database, settings: Settings) -> None:
    """Create the first admin from ADMIN_EMAIL / ADMIN_PASSWORD if there is no admin yet."""
    if not settings.admin_email or db.users.find_one({"role": "admin"}) is not None:
        return
    try:
        db.users.insert_one(
            {
                "name": settings.admin_name,
                "email": settings.admin_email,
                "password_hash": hash_password(settings.admin_password),
                "role": "admin",
                "token_version": 0,
                "created_at": utcnow(),
            }
        )
    except DuplicateKeyError:
        # Either another instance has just created it, or the address belongs to a technician.
        # An existing account is never promoted: somebody else may know its password.
        if db.users.find_one({"role": "admin"}) is None:
            logger.warning("ADMIN_EMAIL belongs to an account that is not an admin; no admin was created")
        return
    logger.info("Created the first admin account")


def prepare_database(app: FastAPI, settings: Settings) -> None:
    if app.state.db is None:
        app.state.db = connect(settings)
    ensure_indexes(app.state.db)
    ensure_admin(app.state.db, settings)


async def look_after_database(app: FastAPI, settings: Settings, ready: asyncio.Event) -> None:
    """Prepare the database, however long it takes to answer, then keep the sample dates fresh."""
    while not app.state.db_ready:
        try:
            await run_in_threadpool(prepare_database, app, settings)
            app.state.db_ready = True
        except Exception:
            logger.exception("The database is not ready, trying again")
            await asyncio.sleep(DATABASE_RETRY_SECONDS)
    while True:
        if settings.seed_sample_data:
            try:
                await run_in_threadpool(refresh_samples, app.state.db)
            except Exception:
                logger.exception("Could not refresh the sample records")
        ready.set()
        await asyncio.sleep(SAMPLE_CHECK_SECONDS)


def create_app(
    settings: Settings | None = None,
    db: Database | None = None,
    load_pipeline: Callable[[Settings], InspectionPipeline | None] = InspectionPipeline.from_settings,
) -> FastAPI:
    settings = settings or get_settings()
    setup_logging()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.pipeline = await run_in_threadpool(load_pipeline, settings)
        if app.state.pipeline is None:
            logger.warning("Detection models not found; photo inspection will return 503")
        app.state.queue = InferenceQueue(max_waiting=settings.inference_queue_size)
        app.state.uploads = analyses.UploadSlots(settings.max_parallel_uploads)

        ready = asyncio.Event()
        database_task = asyncio.create_task(look_after_database(app, settings, ready))
        with suppress(TimeoutError):
            await asyncio.wait_for(ready.wait(), DATABASE_GRACE_SECONDS)
        yield
        database_task.cancel()
        app.state.queue.close()

    app = FastAPI(
        title="Sikka API",
        description="Rail defect detection from photos, and repair tracking.",
        version=meta.VERSION,
        lifespan=lifespan,
        # Every error has the same shape. Declaring it here also replaces FastAPI's own 422 schema.
        responses={"default": {"model": ErrorOut, "description": "Error"}},
    )
    app.state.settings = settings
    app.state.db = db
    app.state.db_ready = False
    app.state.login_limiter = RateLimiter(limit=20, window_seconds=15 * 60)
    app.state.demo_login_limiter = RateLimiter(limit=30, window_seconds=15 * 60)
    app.state.demo_limiter = RateLimiter(limit=settings.demo_analyses_per_hour, window_seconds=60 * 60)
    app.state.demo_total_limiter = RateLimiter(limit=settings.demo_analyses_per_day_total, window_seconds=24 * 60 * 60)

    # The last one added runs first. CORS is outermost, so browsers can read every error,
    # including the 413 and 500 responses made by the other two.
    app.add_middleware(
        BodyLimitMiddleware,
        max_upload_bytes=settings.max_upload_mb * 1024**2,
        upload_path="/api/analyses",
    )
    app.add_middleware(RequestLogMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Retry-After", "X-Request-ID"],
    )
    app.add_exception_handler(RequestValidationError, invalid_request)
    app.add_exception_handler(ConnectionFailure, database_unreachable)
    for module in (meta, auth, users, analyses, defects, reports):
        app.include_router(module.router, prefix="/api")
    return app


def invalid_request(_: Request, error: RequestValidationError) -> JSONResponse:
    """One readable sentence. FastAPI's default repeats the input, which may be a password or a NaN."""
    problems = []
    for item in error.errors():
        field = ".".join(str(part) for part in item["loc"][1:])
        message = item["msg"].removeprefix("Value error, ")
        problems.append(f"{field}: {message}" if field else message)
    return JSONResponse({"detail": "; ".join(problems)}, status_code=422)


def database_unreachable(_: Request, error: ConnectionFailure) -> JSONResponse:
    logger.error("The database cannot be reached", extra={"fields": {"error": type(error).__name__}})
    return JSONResponse(
        {"detail": "The database cannot be reached, please try again in a moment"},
        status_code=503,
        headers={"Retry-After": "10"},
    )
