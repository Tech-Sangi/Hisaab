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
import re
import secrets
import time
from decimal import Decimal
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select

from .. import accounting as a
from .. import models as m
from .. import schemas as s
from ..admin import CompanyExists, create_company
from ..calendar import today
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
NEW_COOKIE = "hisaab_google_new"
ONBOARD_SECONDS = 1800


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


def signup_open(request: Request):
    """New companies from Google: where self sign-up is open, or GOOGLE_SIGNUP_ENABLED is set."""
    return bool(request.app.state.registration_open or settings.google_signup_enabled)


def person_for(db, request: Request, claims: dict):
    """The Hisaab user for these Google claims, or a reason code why there is none.
    "new" means a verified email with no account where sign-up is open: it goes to onboarding."""
    email = str(claims.get("email", "")).strip().lower()
    if claims.get("email_verified") not in (True, "true") or not email:
        return None, "unverified"
    user = db.scalar(select(m.User).where(m.User.email == email))
    if user:
        return (user, None) if user.active else (None, "inactive")
    return None, ("new" if signup_open(request) else "no_account")


def onboarding_ticket(claims: dict, app_challenge: str) -> str:
    email = str(claims["email"]).strip().lower()
    name = (str(claims.get("name") or "").strip() or email.split("@")[0])[:120]
    return sign(
        {"use": "onboard", "email": email, "name": name, "app": app_challenge, "exp": time.time() + ONBOARD_SECONDS}
    )


def read_ticket(ticket: str, verifier: str = ""):
    saved = unsign(ticket)
    if not saved or saved.get("use") != "onboard":
        return None
    # A phone's ticket is bound to that app's PKCE verifier; a browser's lives in an HttpOnly cookie.
    if saved.get("app") and not hmac.compare_digest(challenge_of(verifier or "x"), saved["app"]):
        return None
    return saved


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
    if reason == "new":
        ticket = onboarding_ticket(claims, saved.get("app", ""))
        if mobile:
            response = RedirectResponse(f"{APP_REDIRECT}?{urlencode({'onboard': ticket})}", status_code=303)
        else:
            response = HTMLResponse(
                '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/welcome">'
                '<title>Set up your business</title><p><a href="/welcome">Set up your business</a></p>'
            )
            response.headers["Cache-Control"] = "no-store"
            response.set_cookie(
                NEW_COOKIE,
                ticket,
                max_age=ONBOARD_SECONDS,
                httponly=True,
                secure=settings.cookie_secure and not request.app.state.testing,
                samesite="strict",
                path="/api/v1/auth/google",
            )
        response.delete_cookie(STATE_COOKIE, path="/api/v1/auth/google")
        return response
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


@router.get("/api/v1/auth/google/pending")
def google_pending(request: Request):
    """Who is setting up a business after Google sign-in in this browser, for the onboarding page."""
    saved = read_ticket(request.cookies.get(NEW_COOKIE, ""))
    if not saved or saved.get("app"):
        raise HTTPException(404, "Start again with Continue with Google.")
    return {"email": saved["email"], "name": saved["name"]}


MONEY = re.compile(r"^\d{1,12}(\.\d{1,2})?$")


class OnboardIn(BaseModel):
    company: str = Field(min_length=2, max_length=180)
    name: str = Field(min_length=2, max_length=120)
    pan: str = Field(default="", max_length=20)
    phone: str = Field(default="", max_length=40)
    address: str = Field(default="", max_length=300)
    vat_registered: bool = False
    cash_opening: str = Field(default="0", max_length=24)
    bank_opening: str = Field(default="0", max_length=24)
    # The phone app sends its ticket and PKCE verifier; the browser's ticket is in its cookie.
    ticket: str = Field(default="", max_length=2000)
    verifier: str = Field(default="", max_length=128)

    @field_validator("pan")
    @classmethod
    def nine_digits(cls, value: str) -> str:
        value = value.strip()
        if value and not (len(value) == 9 and value.isascii() and value.isdigit()):
            raise ValueError("a PAN is 9 digits; leave it empty to add it later")
        return value

    @field_validator("cash_opening", "bank_opening")
    @classmethod
    def amount(cls, value: str) -> str:
        # People write 1,00,000 or 100,000; the commas carry no meaning here.
        value = value.strip().replace(",", "") or "0"
        if not MONEY.match(value):
            raise ValueError("enter an amount in rupees, like 25000 or 25000.50")
        return value


@router.post("/api/v1/auth/google/onboard", status_code=201)
def google_onboard(data: OnboardIn, request: Request, response: Response, db: DB):
    """Create the company for a Google-verified email, with its details and opening cash and bank."""
    ip = client_ip(request)
    refuse_if_blocked(request, ("register", ip))
    saved = read_ticket(data.ticket or request.cookies.get(NEW_COOKIE, ""), data.verifier)
    if not saved or not signup_open(request):
        request.app.state.limits["register"].fail(ip)
        raise HTTPException(401, "This Google sign-in has expired. Start again with Continue with Google.")
    request.app.state.limits["register"].fail(ip)  # every company created counts, as with register
    try:
        user = create_company(
            db,
            s.Register(
                company=data.company.strip(),
                name=data.name.strip(),
                email=saved["email"],
                # Unusable: nobody knows it. "Forgot password" sets a real one if they want it.
                password=secrets.token_urlsafe(48)[:64],
            ),
        )
    except CompanyExists:
        raise HTTPException(409, "This Google account already has a Hisaab company. Sign in instead.")
    tenant = db.get(m.Tenant, user.tenant_id)
    tenant.pan, tenant.phone, tenant.address = data.pan, data.phone.strip(), data.address.strip()
    tenant.email, tenant.vat_registered = saved["email"], data.vat_registered
    cash, bank = Decimal(data.cash_opening), Decimal(data.bank_opening)
    if cash or bank:
        entries = [{"account": "1000", "debit": str(cash), "credit": "0"}] if cash else []
        entries += [{"account": "1010", "debit": str(bank), "credit": "0"}] if bank else []
        entries.append({"account": "3000", "debit": "0", "credit": str(cash + bank)})
        doc = a.create_document(
            db,
            user,
            s.DocumentIn.model_validate(
                {
                    "kind": "opening_balance",
                    "date": today().isoformat(),
                    "warehouse_id": a.first_warehouse(db, user.tenant_id),
                    "entries": entries,
                    "notes": "Opening cash and bank, entered at sign-up",
                }
            ),
        )
        a.post_document(db, user, doc.id, f"onboard-{user.id}")
    a.audit(db, user, "company.onboarded", tenant.id, {"via": "google"})
    response.delete_cookie(NEW_COOKIE, path="/api/v1/auth/google")
    return start_session(request, response, db, user)
