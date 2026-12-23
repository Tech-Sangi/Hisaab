"""Authenticator-app codes (RFC 6238: SHA-1, 30-second steps, 6 digits), as Google Authenticator,
Microsoft Authenticator, Aegis and 1Password expect. Only super admins use them."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

STEP = 30
DIGITS = 6


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _key(secret: str) -> bytes:
    return base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))


def code_at(secret: str, step: int, digits: int = DIGITS, digest=hashlib.sha1, key: bytes | None = None) -> str:
    mac = hmac.new(key if key is not None else _key(secret), struct.pack(">Q", step), digest).digest()
    offset = mac[-1] & 0x0F
    number = struct.unpack(">I", mac[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(number % 10**digits).zfill(digits)


def matching_step(secret: str, code: str, after_step: int, at: float | None = None) -> int | None:
    """The time step the code belongs to (now, or one step either side for clock drift), or None.
    A step at or before `after_step` was used already and is refused, so a seen code can't be replayed."""
    code = "".join(code.split())
    if not (len(code) == DIGITS and code.isdigit()):
        return None
    current = int((at if at is not None else time.time()) // STEP)
    for step in (current - 1, current, current + 1):
        if step > after_step and hmac.compare_digest(code_at(secret, step), code):
            return step
    return None


def otpauth_uri(secret: str, account: str, issuer: str = "Hisaab admin") -> str:
    return f"otpauth://totp/{quote(issuer)}:{quote(account)}?secret={secret}&issuer={quote(issuer)}&digits=6&period=30"


def recovery_codes(count: int = 10) -> list[str]:
    alphabet = "23456789abcdefghjkmnpqrstuvwxyz"
    return ["-".join("".join(secrets.choice(alphabet) for _ in range(5)) for _ in range(2)) for _ in range(count)]


def recovery_hash(code: str) -> str:
    return hashlib.sha256(("hisaab-recovery:" + code.strip().lower()).encode()).hexdigest()
