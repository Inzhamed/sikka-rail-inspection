from fastapi import APIRouter, HTTPException, Response, status
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.db import object_id, utcnow
from app.deps import Db
from app.schemas import ErrorOut, PasswordChange, ProfileUpdate, UserCreate, UserOut, UserUpdate, user_out
from app.security import AdminUser, StaffUser, hash_password, verify_password

router = APIRouter(prefix="/users", tags=["users"])

CONFLICT = {409: {"model": ErrorOut, "description": "The email address is already used"}}


def _email_taken() -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A user with this email already exists")


def _find_user(db: Db, user_id: str) -> dict:
    user = db.users.find_one({"_id": object_id(user_id)})
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


def _update_user(db: Db, user: dict, changes: dict) -> UserOut:
    """Save the changes; a new password or role also ends the user's open sessions."""
    if "email" in changes:
        changes["email"] = changes["email"].lower()
    if not changes:
        return user_out(user)
    update: dict = {"$set": changes}
    if "password_hash" in changes or changes.get("role", user["role"]) != user["role"]:
        update["$inc"] = {"token_version": 1}
    try:
        updated = db.users.find_one_and_update({"_id": user["_id"]}, update, return_document=ReturnDocument.AFTER)
    except DuplicateKeyError:  # the unique index decides, so two requests at once cannot both win
        raise _email_taken() from None
    if updated is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user_out(updated)


# Routes on /me are declared before /{user_id} so "me" is not parsed as an id.


@router.patch("/me", response_model=UserOut, responses=CONFLICT)
def update_profile(body: ProfileUpdate, user: StaffUser, db: Db) -> UserOut:
    return _update_user(db, user, body.model_dump(exclude_none=True))


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(body: PasswordChange, user: StaffUser, db: Db) -> Response:
    """Change the password. Every session ends, including this one: sign in again with the new password."""
    if not verify_password(body.current_password, user.get("password_hash")):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    _update_user(db, user, {"password_hash": hash_password(body.new_password)})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("", response_model=list[UserOut])
def list_users(_: AdminUser, db: Db) -> list[UserOut]:
    return [user_out(user) for user in db.users.find().sort("created_at", 1)]


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED, responses=CONFLICT)
def create_user(body: UserCreate, _: AdminUser, db: Db) -> UserOut:
    document = {
        "name": body.name,
        "email": body.email.lower(),
        "password_hash": hash_password(body.password),
        "role": body.role,
        "token_version": 0,
        "created_at": utcnow(),
    }
    try:
        document["_id"] = db.users.insert_one(document).inserted_id
    except DuplicateKeyError:
        raise _email_taken() from None
    return user_out(document)


@router.patch("/{user_id}", response_model=UserOut, responses=CONFLICT)
def update_user(user_id: str, body: UserUpdate, _: AdminUser, db: Db) -> UserOut:
    target = _find_user(db, user_id)
    changes = body.model_dump(exclude_none=True)
    if (
        changes.get("role") == "technician"
        and target["role"] == "admin"
        and db.users.count_documents({"role": "admin"}) <= 1
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The last admin cannot be demoted")
    if "password" in changes:
        changes["password_hash"] = hash_password(changes.pop("password"))
    return _update_user(db, target, changes)


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: str, admin: AdminUser, db: Db) -> Response:
    target = _find_user(db, user_id)
    if target["_id"] == admin["_id"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot delete your own account")
    db.users.delete_one({"_id": target["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
