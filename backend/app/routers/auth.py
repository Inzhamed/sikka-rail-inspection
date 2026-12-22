import uuid
from datetime import timedelta

from fastapi import APIRouter, HTTPException, Request, status

from app.deps import AppSettings, Db
from app.rate_limit import client_ip
from app.schemas import LoginRequest, TokenOut, UserOut, user_out
from app.security import DEMO_PREFIX, CurrentUser, create_access_token, demo_user, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
def login(body: LoginRequest, request: Request, db: Db, settings: AppSettings) -> TokenOut:
    request.app.state.login_limiter.hit(client_ip(request))
    user = db.users.find_one({"email": body.email.strip().lower()})
    # Always verify something: an instant answer would reveal that the account does not exist.
    if not verify_password(body.password, user.get("password_hash") if user else None):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = create_access_token(settings, user, timedelta(minutes=settings.access_token_minutes))
    return TokenOut(access_token=token, user=user_out(user))


@router.post("/demo", response_model=TokenOut)
def demo_login(request: Request, settings: AppSettings) -> TokenOut:
    if not settings.demo_enabled:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Demo access is disabled")
    # Counted apart from staff logins, so demo visitors cannot lock an office out of its accounts.
    request.app.state.demo_login_limiter.hit(client_ip(request))
    user = demo_user(f"{DEMO_PREFIX}{uuid.uuid4().hex}")
    # The session lasts as long as what is saved in it: without it, nobody can open those records.
    token = create_access_token(settings, user, timedelta(hours=settings.demo_ttl_hours))
    return TokenOut(access_token=token, user=user_out(user))


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return user_out(user)
