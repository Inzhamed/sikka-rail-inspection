"""Rail View Guardian API.

Run locally with:
    uvicorn app.main:create_app --factory --reload
"""

import logging
from collections.abc import Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo.database import Database

from app.config import Settings, get_settings
from app.db import connect, ensure_indexes, utcnow
from app.inference.pipeline import InspectionPipeline
from app.rate_limit import RateLimiter
from app.routers import analyses, auth, defects, meta, reports, users
from app.security import hash_password

logger = logging.getLogger("rail_view_guardian")


def ensure_admin(db: Database, settings: Settings) -> None:
    """Create the first admin from ADMIN_EMAIL / ADMIN_PASSWORD if there is no admin yet."""
    if not (settings.admin_email and settings.admin_password):
        return
    if db.users.find_one({"role": "admin"}) is not None:
        return
    db.users.insert_one(
        {
            "name": settings.admin_name,
            "email": settings.admin_email.lower(),
            "password_hash": hash_password(settings.admin_password),
            "role": "admin",
            "created_at": utcnow(),
        }
    )
    logger.info("Created initial admin account %s", settings.admin_email)


def create_app(
    settings: Settings | None = None,
    db: Database | None = None,
    load_pipeline: Callable[[Settings], InspectionPipeline | None] = InspectionPipeline.from_settings,
) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.db = db if db is not None else connect(settings)
        ensure_indexes(app.state.db)
        ensure_admin(app.state.db, settings)
        app.state.pipeline = load_pipeline(settings)
        if app.state.pipeline is None:
            logger.warning("Detection models not found in %s; /api/analyses will return 503", settings.models_dir)
        yield

    app = FastAPI(
        title="Rail View Guardian API",
        description="Rail defect detection and maintenance tracking.",
        version=meta.VERSION,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.login_limiter = RateLimiter(limit=20, window_seconds=15 * 60)
    app.state.demo_limiter = RateLimiter(limit=settings.demo_analyses_per_hour, window_seconds=60 * 60)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["Authorization", "Content-Type"],
    )
    for module in (meta, auth, users, analyses, defects, reports):
        app.include_router(module.router, prefix="/api")
    return app
