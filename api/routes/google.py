"""Sign in with Google (OpenID Connect, authorisation code flow with PKCE).

The browser goes to Google and back to our own callback; Google's script never runs in our
pages, so the strict Content-Security-Policy stays as it is. The server swaps the code for an
ID token directly with Google over TLS, checks it, and signs the person in:

- an active user with that verified email signs in as themselves;
- an unknown email gets a new company with them as Owner, only where self sign-up is open;
- anything else goes back to the sign-in page with a reason.

The phone app opens the same start address in an in-app browser with ?client=mobile and a PKCE
challenge of its own. The callback then sends the app a short-lived signed code (not a session)
which only the app that holds the matching verifier can swap for a session token.
"""

import base64
import hashlib
import hmac
import json
import secrets
import time
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from .. import models as m
from .. import schemas as s
from ..admin import CompanyExists, create_company
from ..config import settings
from ..deps import DB
from ..session import client_ip, refuse_if_blocked, start_session

router = APIRouter()

AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
ISSUERS = {"https://accounts.google.com", "accounts.google.com"}
STATE_COOKIE = "hisaab_google"
STATE_SECONDS = 600
APP_CODE_SECONDS = 120
APP_REDIRECT = "hisaab://google"


def enabled():
    return bool(settings.google_client_id and settings.google_client_secret)


def redirect_uri():
    return settings.app_url.rstrip("/") + "/api/v1/auth/google/callback"


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _key() -> bytes:
    # A key of its own, derived from the client secret, so no second secret has to be configured.
    return hashlib.sha256(b"hisaab-google-sign-in\0" + settings.google_client_secret.encode()).digest()


def sign(data: dict) -> str:
    body = _b64(json.dumps(data, separators=(",", ":")).encode())
    return body + "." + _b64(hmac.new(_key(), body.encode(), hashlib.sha256).digest())


def unsign(token: str) -> dict | None:
    body, _, mac = (token or "").partition(".")
    expected = _b64(hmac.new(_key(), body.encode(), hashlib.sha256).digest())
    if not body or not hmac.compare_digest(mac, expected):
        return None
    try:
        data = json.loads(_unb64(body))
    except ValueError:
        return None
    return data if isinstance(data, dict) and data.get("exp", 0) > time.time() else None


def challenge_of(verifier: str) -> str:
    return _b64(hashlib.sha256(verifier.encode()).digest())


def exchange_code(code: str, verifier: str) -> dict:
    """Swap the code for Google's ID token claims. The token comes straight from Google over TLS,
    so (OpenID Connect Core 3.1.3.7) its claims are checked here rather than its signature."""
    r = httpx.post(
        TOKEN,
        data={
            "code": code,
            "client_id": settings.google_client_id,
            "client_secret": settings.google_client_secret,
            "redirect_uri": redirect_uri(),
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        },
        timeout=10,
    )
    if r.status_code != 200:
        raise ValueError("token exchange refused")
    id_token = r.json().get("id_token", "")
    parts = id_token.split(".")
    if len(parts) != 3:
        raise ValueError("no ID token")
    return json.loads(_unb64(parts[1]))


def back_to_sign_in(reason: str, mobile: bool):
    if mobile:
        return RedirectResponse(f"{APP_REDIRECT}?{urlencode({'error': reason})}", status_code=303)
    response = RedirectResponse(f"/login?{urlencode({'google': reason})}", status_code=303)
    response.delete_cookie(STATE_COOKIE, path="/api/v1/auth/google")
    return response


@router.get("/api/v1/auth/google/start")
def google_start(request: Request, client: str = "", challenge: str = ""):
    if not enabled():
        raise HTTPException(404, "Sign in with Google is not set up on this server")
    mobile = client == "mobile"
    if mobile and not (43 <= len(challenge) <= 128):
        raise HTTPException(422, "The app must send a PKCE challenge")
    verifier, state, nonce = secrets.token_urlsafe(48), secrets.token_urlsafe(24), secrets.token_urlsafe(24)
    query = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": redirect_uri(),
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge_of(verifier),
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    response = RedirectResponse(f"{AUTHORIZE}?{query}", status_code=303)
    cookie = sign(
        {
            "state": state,
            "nonce": nonce,
            "verifier": verifier,
            "app": challenge if mobile else "",
            "exp": time.time() + STATE_SECONDS,
        }
    )
    # Lax, not Strict: it must come back with Google's top-level redirect to the callback.
    response.set_cookie(
        STATE_COOKIE,
        cookie,
        max_age=STATE_SECONDS,
        httponly=True,
        secure=settings.cookie_secure and not request.app.state.testing,
        samesite="lax",
        path="/api/v1/auth/google",
    )
    return response


def person_for(db, request: Request, claims: dict):
    """The Hisaab user for these Google claims, or a reason code why there is none."""
    email = str(claims.get("email", "")).strip().lower()
    if claims.get("email_verified") not in (True, "true") or not email:
        return None, "unverified"
    user = db.scalar(select(m.User).where(m.User.email == email))
    if user:
        return (user, None) if user.active else (None, "inactive")
    if not request.app.state.registration_open:
        return None, "no_account"
    name = (str(claims.get("name") or "").strip() or email.split("@")[0])[:120]
    if len(name) < 2:
        name = email[:120]
    data = s.Register(
        company=f"{name}'s business"[:180],
        name=name,
        email=email,
        # Unusable: nobody knows it. "Forgot password" sets a real one if they want it.
        password=secrets.token_urlsafe(48)[:64],
    )
    try:
        return create_company(db, data), None
    except CompanyExists:
        return None, "no_account"


@router.get("/api/v1/auth/google/callback")
def google_callback(request: Request, db: DB, state: str = "", code: str = "", error: str = ""):
    saved = unsign(request.cookies.get(STATE_COOKIE, ""))
    mobile = bool(saved and saved.get("app"))
    if not saved or not state or not hmac.compare_digest(state, saved.get("state", "")):
        return back_to_sign_in("expired", mobile)
    if error or not code:
        return back_to_sign_in("cancelled", mobile)
    ip = client_ip(request)
    try:
        refuse_if_blocked(request, ("ip", ip))
    except HTTPException:
        return back_to_sign_in("busy", mobile)
    try:
        claims = exchange_code(code, saved["verifier"])
    except (ValueError, httpx.HTTPError):
        request.app.state.limits["ip"].fail(ip)
        return back_to_sign_in("failed", mobile)
    if (
        claims.get("iss") not in ISSUERS
        or claims.get("aud") != settings.google_client_id
        or float(claims.get("exp", 0)) < time.time()
        or not hmac.compare_digest(str(claims.get("nonce", "")), saved.get("nonce", ""))
    ):
        request.app.state.limits["ip"].fail(ip)
        return back_to_sign_in("failed", mobile)
    user, reason = person_for(db, request, claims)
    if not user:
        request.app.state.limits["ip"].fail(ip)
        return back_to_sign_in(reason, mobile)
    if mobile:
        app_code = sign({"user": user.id, "app": saved["app"], "exp": time.time() + APP_CODE_SECONDS})
        response = RedirectResponse(f"{APP_REDIRECT}?{urlencode({'code': app_code})}", status_code=303)
        response.delete_cookie(STATE_COOKIE, path="/api/v1/auth/google")
        return response
    # A page, not a redirect: the session cookie is SameSite=Strict, so the browser only sends it
    # on a navigation that starts on this site. This page makes that navigation.
    response = HTMLResponse(
        '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/">'
        '<title>Signing in</title><p>Signing you in… <a href="/">Continue</a></p>'
    )
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(STATE_COOKIE, path="/api/v1/auth/google")
    start_session(request, response, db, user)
    return response


class AppExchange(BaseModel):
    code: str = Field(max_length=2000)
    verifier: str = Field(min_length=43, max_length=128)


@router.post("/api/v1/auth/google/exchange")
def google_exchange(data: AppExchange, request: Request, response: Response, db: DB):
    """The phone app swaps its signed code, with the PKCE verifier only it knows, for a session."""
    ip = client_ip(request)
    refuse_if_blocked(request, ("ip", ip))
    saved = unsign(data.code)
    if not saved or not hmac.compare_digest(challenge_of(data.verifier), saved.get("app", "")):
        request.app.state.limits["ip"].fail(ip)
        raise HTTPException(401, "This Google sign-in has expired. Try again.")
    user = db.get(m.User, saved.get("user"))
    if not user or not user.active:
        raise HTTPException(401, "This Google sign-in has expired. Try again.")
    return start_session(request, response, db, user)
