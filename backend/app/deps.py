from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from pymongo.database import Database

from app.config import Settings


def get_db(request: Request) -> Database:
    if not request.app.state.db_ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The server is starting, please try again in a moment",
            headers={"Retry-After": "5"},
        )
    return request.app.state.db


def get_app_settings(request: Request) -> Settings:
    return request.app.state.settings


Db = Annotated[Database, Depends(get_db)]
AppSettings = Annotated[Settings, Depends(get_app_settings)]
