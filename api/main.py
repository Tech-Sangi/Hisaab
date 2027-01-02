from contextlib import asynccontextmanager
import logging
import secrets
import time
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg.errors import QueryCanceled
from sqlalchemy.exc import IntegrityError, OperationalError
from .session import bearer_only
from .config import settings
from .routes import ROUTERS
from . import __version__
from . import models as m
from .ratelimit import FailureLimiter, SharedFailureLimiter
import os
import secrets as _secrets
from .mailer import check_mail_settings

logger = logging.getLogger("hisaab")


# Headers for the app's pages. vercel.json sends the same ones on the live site, where Vercel serves
# the pages itself; tests/test_hardening.py keeps the two copies identical. The sha256 is the theme
# script inside index.html: change that script and its hash must change with it.
PAGE_HEADERS = {
    "Content-Security-Policy": "default-src 'self'; script-src 'self' 'sha256-4oU33AQFVKZKC4grIQHoek5QygBSkvu1n+ZQGdjEb1Y='; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
}


def allowed_origins(base_url):
    """This server, the configured public address, and the Vite dev server only for a local install."""
    origins = {base_url.rstrip("/"), settings.app_url.rstrip("/")}
    if settings.app_url.startswith(("http://127.0.0.1", "http://localhost")):
        origins |= {"http://127.0.0.1:5188", "http://localhost:5188"}
    return origins


def create_app(database_url=None, testing=False, registration_enabled=None, statement_timeout_seconds=None):
    engine, factory = m.database(
        database_url or settings.database_url,
        settings.statement_timeout_seconds if statement_timeout_seconds is None else statement_timeout_seconds,
    )

    @asynccontextmanager
    async def lifespan(app):
        if testing:
            m.Base.metadata.create_all(engine)
            from .db_guards import install_guards

            with engine.begin() as connection:
                install_guards(connection)
        if settings.tax_billing_enabled:
            raise RuntimeError(
                "Live tax billing is not released. A verified IRD/CBMS adapter and compliance acceptance are required before enabling it."
            )
        if not testing and settings.demo_mode:
            from .seed import seed_demo

            with factory.begin() as db:
                seed_demo(db)
        yield
        engine.dispose()

    app = FastAPI(
        title="Hisaab Accounting API",
        version=__version__,
        lifespan=lifespan,
        description="Tenant-scoped accounting API. Posting requires an Idempotency-Key. Monetary values are decimal strings.",
    )
    app.state.engine, app.state.session_factory = engine, factory
    app.state.testing = testing
    app.state.registration_open = (
        settings.registration_enabled if registration_enabled is None else registration_enabled
    )
    app.state.outbox = [] if testing else None  # tests read sent emails here
    if testing and not settings.billing_secret_key:
        settings.billing_secret_key = _secrets.token_hex(32)  # a real server reads BILLING_SECRET_KEY
    if not testing:
        check_mail_settings()

    @app.middleware("http")
    async def guard_requests(request: Request, call_next):
        started, request_id = time.monotonic(), secrets.token_hex(8)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            origin = request.headers.get("origin")
            # A request signed in with a Bearer token (the mobile app) carries no ambient credential a
            # third-party page could borrow, so the cross-site check that protects the cookie isn't needed.
            if bearer_only(request):
                pass
            elif (
                origin
                and origin not in allowed_origins(str(request.base_url))
                or request.headers.get("sec-fetch-site") == "cross-site"
            ):
                return JSONResponse({"detail": "Cross-origin writes are not allowed"}, status_code=403)
            if int(request.headers.get("content-length", "0") or 0) > 2_500_000:
                return JSONResponse({"detail": "Request is too large"}, status_code=413)
        response = await call_next(request)
        response.headers.setdefault("X-Frame-Options", "DENY")  # an inline PDF allows the app's own print frame
        response.headers.update(
            {
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "same-origin",
                "X-Request-ID": request_id,
                "Cache-Control": "no-store" if request.url.path.startswith("/api") else "no-cache",
            }
        )
        if not request.url.path.startswith("/api"):
            response.headers.update(PAGE_HEADERS)
        if request.url.scheme == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        if response.status_code >= 400:
            logger.warning(
                "request_failed method=%s path=%s status=%s request_id=%s elapsed_ms=%d",
                request.method,
                request.url.path,
                response.status_code,
                request_id,
                (time.monotonic() - started) * 1000,
            )
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # FastAPI echoes each rejected value back; that would put passwords in replies and in anything that logs them.
        errors = [{k: v for k, v in e.items() if k not in ("input", "url")} for e in exc.errors()]
        return JSONResponse({"detail": jsonable_encoder(errors)}, status_code=422)

    @app.exception_handler(IntegrityError)
    async def integrity_error(request, exc):
        return JSONResponse(
            {"detail": "A conflicting record already exists. Refresh and check for duplicates."}, status_code=409
        )

    @app.exception_handler(OperationalError)
    async def database_error(request, exc):
        if isinstance(exc.orig, QueryCanceled):
            return JSONResponse(
                {
                    "detail": "This took too long and was stopped. Nothing was saved. Try again, or choose a shorter date range."
                },
                status_code=503,
            )
        raise exc

    # Only failures count, so a busy office sharing one address is never locked out by
    # its own successful sign-ins. Behind the proxy, request.client is the real client
    # address (uvicorn applies X-Forwarded-For from FORWARDED_ALLOW_IPS peers).
    on_vercel = app.state.on_vercel = bool(os.environ.get("VERCEL")) and not testing
    shared = (settings.shared_rate_limits or on_vercel) and not testing
    limit = (
        (lambda name, n, window=900: SharedFailureLimiter(factory, name, n, window))
        if shared
        else (lambda name, n, window=900: FailureLimiter(n, window))
    )
    app.state.limits = {
        "ip": limit("ip", 30),  # failed sign-ins from one address
        "account": limit("account", 10),  # failed sign-ins for one email, from anywhere
        "register": limit("register", 10),  # every registration attempt from one address
        "register_account": limit("register_account", 3),  # code emails one connection asks for one address
        "register_inbox": limit("register_inbox", 10),  # code emails for one address, from any connection
        "signup_code": limit("signup_code", 20),  # wrong or expired sign-up codes from one address
        "password": limit("password", 10),  # wrong current passwords for one signed-in user
        "reset_ip": limit("reset_ip", 10),  # every reset-link request from one address
        "reset_account": limit("reset_account", 3),  # every reset-link request for one email, existing or not
        "reset_token": limit("reset_token", 20),  # invalid or expired reset tokens from one address
        "demo_ip": limit("demo_ip", 5),  # every demo request from one address
        "pay_request": limit("pay_request", 6, 3600),  # payment requests a company starts in an hour
        "proof_tenant": limit("proof_tenant", 10, 3600),  # screenshots one company uploads in an hour
        "proof_ip": limit("proof_ip", 20, 3600),  # screenshots from one address in an hour
        "totp": limit("totp", 5),  # authenticator code attempts for one super admin, cleared by a right one
        "totp_day": limit("totp_day", 20, 86400),  # the same, per UTC day, so slow guessing also stops
        "invite_token": limit("invite_token", 20),  # unknown or used admin invitation links from one address
        "invite_attempt": limit("invite_attempt", 5),  # wrong codes or passwords accepting one admin invitation
        "invite_attempt_day": limit(
            "invite_attempt_day", 20, 86400
        ),  # the same per day, so the 72-hour link can't be worn down
    }
    challenge_on = settings.auth_challenge and not testing
    challenge_secret = settings.auth_challenge_secret or _secrets.token_hex(32)
    app.state.challenge = {"enabled": challenge_on, "secret": challenge_secret}

    for router in ROUTERS:
        app.include_router(router)

    dist = Path(__file__).parent.parent / "dist"
    if dist.exists():
        from starlette.exceptions import HTTPException as StarletteHTTPException

        class SPAFiles(StaticFiles):
            async def get_response(self, path, scope):
                # Starlette passes an OS path here (backslashes on Windows), so normalise before matching.
                clean = path.replace("\\", "/").strip("/")
                if clean.startswith(("api/", "openapi")):
                    raise StarletteHTTPException(404)
                # A pre-rendered page (/pricing -> pricing/index.html) is served at its own address, without the
                # trailing-slash redirect, so it matches its canonical link.
                page = (dist / clean / "index.html").resolve()
                if clean and "." not in clean and page.is_relative_to(dist.resolve()) and page.is_file():
                    return await super().get_response(f"{clean}/index.html", scope)
                shell = "app.html" if (dist / "app.html").exists() else "index.html"
                is_route = "." not in path.rsplit("/", 1)[-1]
                try:
                    response = await super().get_response(path, scope)
                except StarletteHTTPException as error:
                    if error.status_code == 404 and is_route:
                        return await super().get_response(shell, scope)
                    raise
                # With html=True, Starlette answers a missing file with dist/404.html and a 404 status instead of
                # raising, which sent /login, /sales and every other app address out as "not found". Those are the
                # app's own routes: serve its shell with a 200, as vercel.json does.
                if response.status_code == 404 and is_route:
                    return await super().get_response(shell, scope)
                return response

        app.mount("/", SPAFiles(directory=str(dist), html=True), name="web")
    return app


app = create_app()
