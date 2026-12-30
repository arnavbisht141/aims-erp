"""Password hashing, session tokens and id generation."""

import hashlib
import re
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_hasher = PasswordHasher()  # argon2id with the library's current recommended parameters

# Verified against when the account does not exist, so "no such account" and "wrong
# password" take the same time and cannot be told apart by timing.
_DUMMY_HASH = _hasher.hash("not-a-real-password")

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    """True only for a matching password. A missing hash (no password set) never matches."""
    try:
        if password_hash is None:
            _hasher.verify(_DUMMY_HASH, password)
            return False
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def new_token() -> str:
    """A 256-bit random token for the session cookie."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Tokens are high-entropy, so a plain SHA-256 is enough (no salt or slow hash needed)."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_id(prefix: str = "") -> str:
    return f"{prefix}{secrets.token_urlsafe(9)}".replace("=", "")


def is_valid_client_id(value: str) -> bool:
    return bool(_ID_RE.match(value))
