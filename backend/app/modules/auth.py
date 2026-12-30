from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from typing import Dict, List, Optional, Tuple

from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app.config import DATA_DIR, settings
from app.languages import VALID_LANGUAGE_CODES

USERS_FILE = DATA_DIR / "users.json"
AUTH_DISCLAIMER = "LOCAL PROTOTYPE AUTH — NOT GOVERNMENT DIGILOCKER / AADHAAR AUTH"

_RUNTIME_SECRET = secrets.token_hex(32)


def _get_secret() -> bytes:
    configured = (settings.auth_secret or "").strip()
    return (configured or _RUNTIME_SECRET).encode("utf-8")


def _normalize_email(email: str) -> str:
    return (email or "").strip().lower()


def _normalize_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    # Keep last 10 digits if user typed +91 prefix
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    return digits


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: Optional[str] = Field(default=None, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=25)
    # Kept for backward compatibility if a caller passes a single identifier
    identifier: Optional[str] = Field(default=None, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    preferred_language: str = Field(default="hi")


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=4, max_length=120, description="Email or 10-digit Mobile Number")
    password: str = Field(min_length=1, max_length=128)


class PublicUser(BaseModel):
    user_id: str
    name: str
    email: str = ""
    phone: str = ""
    identifier: str
    preferred_language: str
    created_at: str


def _load_users() -> List[dict]:
    if not USERS_FILE.exists():
        return []
    try:
        return json.loads(USERS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return []


def _save_users(users: List[dict]) -> None:
    USERS_FILE.parent.mkdir(parents=True, exist_ok=True)
    USERS_FILE.write_text(json.dumps(users, indent=2, ensure_ascii=False), encoding="utf-8")


def _hash_password(password: str, salt_hex: Optional[str] = None) -> Tuple[str, str]:
    salt = bytes.fromhex(salt_hex) if salt_hex else os.urandom(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return salt.hex(), digest.hex()


def _verify_password(password: str, salt_hex: str, expected_hash_hex: str) -> bool:
    _, actual_hex = _hash_password(password, salt_hex=salt_hex)
    return hmac.compare_digest(actual_hex, expected_hash_hex)


def _create_token(user_id: str, identifier: str) -> str:
    exp = int(time.time()) + max(1, settings.auth_token_ttl_hours) * 3600
    payload = {"sub": user_id, "id": identifier, "exp": exp}
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_get_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{payload_b64}.{sig_b64}"


def _to_public_user(u: dict) -> PublicUser:
    return PublicUser(
        user_id=u["user_id"],
        name=u["name"],
        email=u.get("email", ""),
        phone=u.get("phone", ""),
        identifier=u.get("identifier") or u.get("email") or u.get("phone") or "",
        preferred_language=u.get("preferred_language", "hi"),
        created_at=u.get("created_at", ""),
    )


def verify_token(token: str) -> Optional[PublicUser]:
    if not token or "." not in token:
        return None
    parts = token.split(".", 1)
    if len(parts) != 2:
        return None
    payload_b64, sig_b64 = parts
    expected_sig = hmac.new(_get_secret(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig_b64, expected_b64):
        return None
    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
    except Exception:
        return None
    if int(payload.get("exp", 0)) < int(time.time()):
        return None
    uid = payload.get("sub")
    for u in _load_users():
        if u.get("user_id") == uid:
            return _to_public_user(u)
    return None


def require_auth(authorization: Optional[str] = Header(default=None)) -> PublicUser:
    """FastAPI dependency enforcing valid Bearer token on all account-protected routes."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    token = authorization.split(" ", 1)[1].strip()
    user = verify_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session. Please sign in again.")
    return user


def require_admin(
    user: PublicUser = Depends(require_auth),
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
) -> PublicUser:
    """Require a separate shared secret for production knowledge-base writes.

    Development keeps the existing signed-in workflow convenient. Production
    fails closed if the admin secret is absent or does not match.
    """
    if settings.app_env.strip().lower() not in {"production", "prod"}:
        return user

    expected = (settings.admin_api_key or "").strip()
    if not expected:
        raise HTTPException(
            status_code=503,
            detail="Administrative operations are disabled: ADMIN_API_KEY is not configured.",
        )
    supplied = (x_admin_key or "").strip()
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=403, detail="Admin access denied.")
    return user


_GUEST_ID_RE = re.compile(r"^gst_[a-f0-9]{16,40}$")


def create_guest_session() -> Dict[str, str]:
    """Issues a lightweight opaque guest session ID (no personal data stored)."""
    gid = f"gst_{secrets.token_hex(12)}"
    return {
        "guest_session_id": gid,
        "mode": "guest",
        "disclaimer": "Guest testing session — conversations stay in this browser until you sign in.",
    }


def require_auth_or_guest(
    authorization: Optional[str] = Header(default=None),
    x_guest_session: Optional[str] = Header(default=None),
) -> PublicUser:
    """
    Safe dual-mode dependency for permitted User Testing endpoints ONLY:
    - Valid Bearer token -> authenticated user.
    - Valid X-Guest-Session header -> ephemeral guest identity (user_id='gst_...').
    Never exposes private user history, saved applications, or admin/reload endpoints!
    """
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        user = verify_token(token)
        if user:
            return user
        raise HTTPException(status_code=401, detail="Invalid or expired session. Please sign in again.")

    if x_guest_session and _GUEST_ID_RE.match(x_guest_session.strip()):
        gid = x_guest_session.strip()
        return PublicUser(
            user_id=gid,
            name="Guest Tester",
            email="",
            phone="",
            identifier=gid,
            preferred_language="hi",
            created_at="",
        )

    raise HTTPException(
        status_code=401,
        detail="Please sign in or click 'Try Without Login' to start a guest testing session.",
    )


def update_user_language(user_id: str, lang_code: str) -> PublicUser:
    if lang_code not in VALID_LANGUAGE_CODES:
        raise ValueError(f"Unsupported language code: {lang_code}")
    users = _load_users()
    for u in users:
        if u.get("user_id") == user_id:
            u["preferred_language"] = lang_code
            _save_users(users)
            return _to_public_user(u)
    raise ValueError("User account not found.")


def register_user(req: RegisterRequest) -> Dict:
    users = _load_users()

    raw_email = req.email or (req.identifier if req.identifier and "@" in req.identifier else "")
    raw_phone = req.phone or (req.identifier if req.identifier and "@" not in req.identifier else "")
    email = _normalize_email(raw_email)
    phone = _normalize_phone(raw_phone)

    if not email and not phone:
        raise ValueError("Please provide both Email and Mobile Number (at least one is required).")
    if email and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise ValueError("Please enter a valid Email address.")
    if phone and (len(phone) < 10 or len(phone) > 15):
        raise ValueError("Please enter a valid 10-digit Mobile Number.")

    if email and any(u.get("email") == email or u.get("identifier") == email for u in users):
        raise ValueError("An account with this Email already exists.")
    if phone and any(u.get("phone") == phone for u in users):
        raise ValueError("An account with this Mobile Number already exists.")

    salt_hex, hash_hex = _hash_password(req.password)
    user_id = f"usr_{secrets.token_hex(6)}"
    created_at = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime())
    primary_ident = email or phone

    record = {
        "user_id": user_id,
        "name": req.name.strip(),
        "email": email,
        "phone": phone,
        "identifier": primary_ident,
        "preferred_language": req.preferred_language if req.preferred_language in VALID_LANGUAGE_CODES else "hi",
        "salt": salt_hex,
        "password_hash": hash_hex,
        "created_at": created_at,
    }
    users.append(record)
    _save_users(users)

    token = _create_token(user_id, primary_ident)
    return {
        "token": token,
        "token_type": "bearer",
        "user": _to_public_user(record).model_dump(),
        "disclaimer": AUTH_DISCLAIMER,
    }


def login_user(req: LoginRequest) -> Dict:
    users = _load_users()
    raw = req.identifier.strip()
    ident_email = _normalize_email(raw)
    ident_phone = _normalize_phone(raw)

    match = next(
        (
            u
            for u in users
            if (ident_email and (u.get("email") == ident_email or u.get("identifier") == ident_email))
            or (ident_phone and len(ident_phone) >= 10 and u.get("phone") == ident_phone)
        ),
        None,
    )
    if not match or not _verify_password(req.password, match["salt"], match["password_hash"]):
        raise PermissionError("Invalid Email/Mobile Number or password.")

    token = _create_token(match["user_id"], match.get("identifier") or ident_email or ident_phone)
    return {
        "token": token,
        "token_type": "bearer",
        "user": _to_public_user(match).model_dump(),
        "disclaimer": AUTH_DISCLAIMER,
    }
