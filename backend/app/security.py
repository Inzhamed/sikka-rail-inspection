from collections.abc import Callable
from datetime import timedelta
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings
from app.db import object_id, utcnow
from app.deps import get_db

DEMO_PREFIX = "demo-"
# Checked when an account does not exist, so that login takes as long as for one that does.
_DUMMY_HASH = "$2b$12$1KlamJQoH7.EkxUXBQuBA.AHE06RwfeHwuEzU6JdTMtWr55G8RSP2"
_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str | None) -> bool:
    try:
        matches = bcrypt.checkpw(password.encode(), (password_hash or _DUMMY_HASH).encode())
    except ValueError:  # over 72 bytes, or not text that can be encoded
        return False
    return matches and password_hash is not None


def create_access_token(settings: Settings, user: dict, lifetime: timedelta) -> str:
    payload = {
        "sub": str(user["_id"]),
        "role": user["role"],
        "ver": user.get("token_version", 0),
        "exp": utcnow() + lifetime,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def demo_user(subject: str) -> dict:
    return {
        "_id": subject,
        "name": "Demo visitor",
        "email": "demo@sikka.invalid",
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
        payload = jwt.decode(
            credentials.credentials,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["exp", "sub"]},
        )
    except jwt.PyJWTError:
        raise unauthorized from None

    subject = payload["sub"]
    if payload.get("role") == "demo" and subject.startswith(DEMO_PREFIX):
        if not settings.demo_enabled:
            raise unauthorized
        return demo_user(subject)

    # Look the account up on every request, so deleting it takes effect immediately. A new password
    # or role raises token_version, which ends every session opened before the change.
    user = get_db(request).users.find_one({"_id": object_id(subject)})
    if user is None or payload.get("ver", 0) != user.get("token_version", 0):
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
# Staff records are deleted by admins only. A demo visitor can delete what they saved themselves.
DeletingUser = Annotated[dict, Depends(require_roles("admin", "demo"))]
InspectorUser = Annotated[dict, Depends(require_roles("admin", "technician", "demo"))]
