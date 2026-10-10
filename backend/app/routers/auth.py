import uuid

from fastapi import APIRouter, HTTPException, Request, status

from app.deps import AppSettings, Db
from app.rate_limit import client_ip
from app.schemas import LoginRequest, TokenOut, UserOut, user_out
from app.security import DEMO_PREFIX, CurrentUser, create_access_token, demo_user, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

DEMO_TOKEN_MINUTES = 4 * 60


@router.post("/login", response_model=TokenOut)
def login(body: LoginRequest, request: Request, db: Db) -> TokenOut:
    request.app.state.login_limiter.hit(client_ip(request))
    user = db.users.find_one({"email": body.email.strip().lower()})
    if user is None or not verify_password(body.password, user.get("password_hash")):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    token = create_access_token(request, str(user["_id"]), user["role"])
    return TokenOut(access_token=token, user=user_out(user))


@router.post("/demo", response_model=TokenOut)
def demo_login(request: Request, settings: AppSettings) -> TokenOut:
    if not settings.demo_enabled:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Demo access is disabled")
    request.app.state.login_limiter.hit(client_ip(request))
    subject = f"{DEMO_PREFIX}{uuid.uuid4().hex[:12]}"
    token = create_access_token(request, subject, "demo", minutes=DEMO_TOKEN_MINUTES)
    return TokenOut(access_token=token, user=user_out(demo_user(subject)))


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> UserOut:
    return user_out(user)
