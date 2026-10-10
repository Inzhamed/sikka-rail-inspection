from collections.abc import Callable
from datetime import timedelta
from typing import Annotated

import bcrypt
import jwt
from bson import ObjectId
from bson.errors import InvalidId
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.db import utcnow

DEMO_PREFIX = "demo-"
_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode(), password_hash.encode())
    except ValueError:
        return False


def create_access_token(request: Request, subject: str, role: str, minutes: int | None = None) -> str:
    settings = request.app.state.settings
    expires = utcnow() + timedelta(minutes=minutes or settings.access_token_minutes)
    payload = {"sub": subject, "role": role, "exp": expires}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def demo_user(subject: str) -> dict:
    return {
        "_id": subject,
        "name": "Demo visitor",
        "email": "demo@rail-view-guardian.app",
        "role": "demo",
        "created_at": None,
    }


def get_current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> dict:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None:
        raise unauthorized

    settings = request.app.state.settings
    try:
        payload = jwt.decode(credentials.credentials, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.PyJWTError:
        raise unauthorized from None

    subject = str(payload.get("sub", ""))
    if payload.get("role") == "demo" and subject.startswith(DEMO_PREFIX):
        if not settings.demo_enabled:
            raise unauthorized
        return demo_user(subject)

    # Look the account up on every request so deleted users and role changes apply immediately.
    try:
        user = request.app.state.db.users.find_one({"_id": ObjectId(subject)})
    except InvalidId:
        user = None
    if user is None:
        raise unauthorized
    return user


CurrentUser = Annotated[dict, Depends(get_current_user)]


def require_roles(*roles: str) -> Callable[[dict], dict]:
    def checker(user: CurrentUser) -> dict:
        if user["role"] not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have permission to do this")
        return user

    return checker


AdminUser = Annotated[dict, Depends(require_roles("admin"))]
StaffUser = Annotated[dict, Depends(require_roles("admin", "technician"))]
InspectorUser = Annotated[dict, Depends(require_roles("admin", "technician", "demo"))]
