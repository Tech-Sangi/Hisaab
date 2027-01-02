from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOCAL_DATABASE_URL = "postgresql+psycopg://hisaab:hisaab-local-only@127.0.0.1:55438/hisaab"


def normalize_database_url(url: str) -> str:
    """Turn a provider URL (postgres://..., Supabase/Vercel) into a SQLAlchemy psycopg URL.

    Drops provider-only query parameters such as ``supa=`` that libpq rejects, and keeps sslmode.
    """
    if not url.startswith(("postgres://", "postgresql://", "postgresql+")):
        return url
    parts = urlsplit(url)
    if parts.scheme in ("postgres", "postgresql"):
        parts = parts._replace(scheme="postgresql+psycopg")
    if parts.scheme.startswith("postgresql"):
        query = [
            (k, v)
            for k, v in parse_qsl(parts.query)
            if k in {"sslmode", "connect_timeout", "options", "application_name"}
        ]
        if parts.hostname not in ("127.0.0.1", "localhost") and not any(k == "sslmode" for k, _ in query):
            query.append(("sslmode", "require"))
        parts = parts._replace(query=urlencode(query))
    return urlunsplit(parts)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = ""
    # Set by the Vercel Supabase integration; used when DATABASE_URL is not set.
    postgres_url: str = ""
    demo_mode: bool = False
    registration_enabled: bool = False
    cookie_secure: bool = True
    tax_billing_enabled: bool = False
    encryption_key: str = ""
    ai_base_url: str = ""
    ai_api_key: str = ""
    ai_model: str = ""
    ai_daily_limit: int = 25
    # The assistant (proposes records; a person approves each one). Off unless set; each company also opts in.
    ai_agent_enabled: bool = False
    # Optional cheaper model for the assistant's first try; it hands over to AI_MODEL when it gets stuck.
    ai_model_small: str = ""
    ai_agent_daily_turns: int = 200
    ai_agent_user_per_minute: int = 10
    # Tokens a company may use a month unless its owner sets a lower budget.
    ai_monthly_token_budget: int = 2_000_000
    # Prices per million tokens in USD, copied from the provider's console, for the usage estimate.
    ai_price_input: float = 0.0
    ai_price_cached: float = 0.0
    ai_price_output: float = 0.0
    session_hours: int = 12
    # The mobile app stays signed in longer (30 days): a phone is personal and locked, and the token
    # lives in Android's encrypted storage. Signing out, password changes and deactivation still end it.
    mobile_session_hours: int = 720
    statement_timeout_seconds: int = 25  # 0 turns the database time limit off
    # Public address people open in their browser; reset links point here.
    app_url: str = "http://127.0.0.1:5188"
    # "console" prints emails to the API log (development); "resend" or "smtp" sends them.
    mail_backend: str = "console"
    resend_api_key: str = ""
    mail_from: str = "Hisaab <no-reply@localhost>"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_starttls: bool = True
    # Amazon SES region for MAIL_BACKEND=ses: where the sending domain is verified (techsangi.com.np: us-east-1).
    ses_region: str = "us-east-1"
    password_reset_minutes: int = 30
    # Where demo requests from the public contact form are emailed (Tech Sangi's sales inbox).
    # Empty is fine with MAIL_BACKEND=console; any real backend needs an address.
    demo_request_to: str = ""
    # Bot protection. AUTH_CHALLENGE turns on the proof-of-work check for sign-in, sign-up and
    # reset requests; AUTH_CHALLENGE_SECRET signs the puzzles (any long random string, the same
    # on every instance). SHARED_RATE_LIMITS keeps failure counters in the database; it is
    # turned on automatically on Vercel, where many instances serve one site.
    auth_challenge: bool = False
    auth_challenge_secret: str = ""
    shared_rate_limits: bool = False
    # Sign in with Google. Both come from a Google Cloud "Web application" OAuth client whose
    # authorised redirect URI is APP_URL + /api/v1/auth/google/callback. Unset = no Google button.
    google_client_id: str = ""
    google_client_secret: str = ""
    # Let a Google-verified email with no account set up a new company, even where password
    # sign-up is closed. Off by default: the live site creates accounts by invitation.
    google_signup_enabled: bool = False
    # Plans paid by QR (api/billing.py). BILLING_SECRET_KEY encrypts payment screenshots and super admin
    # authenticator secrets, and signs the short-lived screenshot links: any long random string, the same on
    # every instance, kept in Vercel's environment or SSM. Unset outside tests = payment proofs and the
    # admin panel are switched off. It is not ENCRYPTION_KEY, which belongs to the backups.
    billing_secret_key: str = ""
    # The merchant whose QR is shown, and the QR image under public/. Super admins can't change the image:
    # a stolen admin session must not be able to redirect payments.
    billing_merchant_name: str = "Tech Sangi Private Limited"
    billing_qr_image: str = "/qr/techsangi-fonepay.webp"
    # Length of the free trial a NEW company gets. Each company's trial end is stored on its subscription
    # when it signs up (billing.start_trial), so changing this never shortens or lengthens a trial already given.
    billing_trial_days: int = 14

    @field_validator("*", mode="before")
    @classmethod
    def _strip_text(cls, value):
        # Values pasted via some shells arrive with a BOM or trailing newline.
        return value.strip().lstrip("﻿").strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def _resolve_database_url(self):
        self.database_url = normalize_database_url(self.database_url or self.postgres_url or LOCAL_DATABASE_URL)
        return self


settings = Settings()
