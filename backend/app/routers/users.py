from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, HTTPException, Response, status

from app.db import utcnow
from app.deps import Db
from app.schemas import PasswordChange, ProfileUpdate, UserCreate, UserOut, UserUpdate, user_out
from app.security import AdminUser, StaffUser, hash_password, verify_password

router = APIRouter(prefix="/users", tags=["users"])


def _find_user(db: Db, user_id: str) -> dict:
    try:
        user = db.users.find_one({"_id": ObjectId(user_id)})
    except InvalidId:
        user = None
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


def _ensure_email_free(db: Db, email: str, owner_id: ObjectId | None = None) -> None:
    existing = db.users.find_one({"email": email})
    if existing is not None and existing["_id"] != owner_id:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A user with this email already exists")


# Routes on /me are declared before /{user_id} so "me" is not parsed as an id.


@router.patch("/me", response_model=UserOut)
def update_profile(body: ProfileUpdate, user: StaffUser, db: Db) -> UserOut:
    changes = body.model_dump(exclude_none=True)
    if "email" in changes:
        changes["email"] = changes["email"].lower()
        _ensure_email_free(db, changes["email"], user["_id"])
    if "name" in changes:
        changes["name"] = changes["name"].strip()
    if changes:
        db.users.update_one({"_id": user["_id"]}, {"$set": changes})
    return user_out(db.users.find_one({"_id": user["_id"]}))


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
def change_password(body: PasswordChange, user: StaffUser, db: Db) -> Response:
    if not verify_password(body.current_password, user.get("password_hash")):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    db.users.update_one({"_id": user["_id"]}, {"$set": {"password_hash": hash_password(body.new_password)}})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("", response_model=list[UserOut])
def list_users(_: AdminUser, db: Db) -> list[UserOut]:
    return [user_out(user) for user in db.users.find().sort("created_at", 1)]


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(body: UserCreate, _: AdminUser, db: Db) -> UserOut:
    email = body.email.lower()
    _ensure_email_free(db, email)
    document = {
        "name": body.name.strip(),
        "email": email,
        "password_hash": hash_password(body.password),
        "role": body.role,
        "created_at": utcnow(),
    }
    document["_id"] = db.users.insert_one(document).inserted_id
    return user_out(document)


@router.patch("/{user_id}", response_model=UserOut)
def update_user(user_id: str, body: UserUpdate, _: AdminUser, db: Db) -> UserOut:
    target = _find_user(db, user_id)
    changes = body.model_dump(exclude_none=True)
    if "password" in changes:
        changes["password_hash"] = hash_password(changes.pop("password"))
    if "email" in changes:
        changes["email"] = changes["email"].lower()
        _ensure_email_free(db, changes["email"], target["_id"])
    if "name" in changes:
        changes["name"] = changes["name"].strip()
    if (
        changes.get("role") == "technician"
        and target["role"] == "admin"
        and db.users.count_documents({"role": "admin"}) <= 1
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The last admin cannot be demoted")
    if changes:
        db.users.update_one({"_id": target["_id"]}, {"$set": changes})
    return user_out(db.users.find_one({"_id": target["_id"]}))


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: str, admin: AdminUser, db: Db) -> Response:
    target = _find_user(db, user_id)
    if target["_id"] == admin["_id"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot delete your own account")
    db.users.delete_one({"_id": target["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
