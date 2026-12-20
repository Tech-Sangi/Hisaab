"""Sign in with Google: existing users, new companies only where sign-up is open, and the app's code swap."""

import time
from urllib.parse import parse_qs, urlsplit

import pytest

from api.config import settings
from api.routes import google


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setattr(settings, "google_client_id", "client-123.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "google_client_secret", "test-secret")
    claims = {}

    def fake_exchange(code, verifier):
        assert code == "good-code" and len(verifier) >= 43
        return dict(claims)

    monkeypatch.setattr(google, "exchange_code", fake_exchange)
    return claims


def start(test_client, **params):
    r = test_client.get("/api/v1/auth/google/start", params=params, follow_redirects=False)
    assert r.status_code == 303, r.text
    query = parse_qs(urlsplit(r.headers["location"]).query)
    assert query["code_challenge_method"] == ["S256"]
    return query["state"][0], query["nonce"][0]


def callback(client, state, code="good-code"):
    return client.get("/api/v1/auth/google/callback", params={"state": state, "code": code}, follow_redirects=False)


def google_claims(claims, expected_nonce, email, **extra):
    claims.clear()
    claims.update(
        {
            "iss": "https://accounts.google.com",
            "aud": settings.google_client_id,
            "exp": time.time() + 300,
            "nonce": expected_nonce,
            "email": email,
            "email_verified": True,
            "name": "Sita Sharma",
            **extra,
        }
    )


def test_options_say_whether_google_is_set_up(client, configured, monkeypatch):
    assert client.get("/api/v1/auth/options").json()["google_enabled"] is True
    monkeypatch.setattr(settings, "google_client_secret", "")
    assert client.get("/api/v1/auth/options").json()["google_enabled"] is False
    assert client.get("/api/v1/auth/google/start", follow_redirects=False).status_code == 404


def test_existing_user_signs_in(client, configured):
    email = client.get("/api/v1/me").json()["email"]
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, email.upper())
    r = callback(client, state)
    assert r.status_code == 200 and 'http-equiv="refresh"' in r.text
    assert client.get("/api/v1/me").json()["email"] == email


def test_new_email_gets_a_company_when_sign_up_is_open(client, configured):
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "new.owner@example.com")
    assert callback(client, state).status_code == 200
    me = client.get("/api/v1/me").json()
    assert me["email"] == "new.owner@example.com" and me["role"] == "Owner"


def test_new_email_refused_when_sign_up_is_closed(client, configured):
    client.app.state.registration_open = False
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "stranger@example.com")
    r = callback(client, state)
    assert r.status_code == 303 and r.headers["location"] == "/login?google=no_account"
    assert client.get("/api/v1/me").status_code == 401


@pytest.mark.parametrize(
    "change",
    [{"email_verified": False}, {"aud": "someone-else"}, {"iss": "https://evil.example"}, {"nonce": "wrong"}],
)
def test_bad_claims_are_refused(client, configured, change):
    client.post("/api/v1/auth/logout")
    state, nonce = start(client)
    google_claims(configured, nonce, "new.owner@example.com", **change)
    r = callback(client, state)
    assert r.status_code == 303 and r.headers["location"].startswith("/login?google=")
    assert client.get("/api/v1/me").status_code == 401


def test_wrong_state_is_refused(client, configured):
    client.post("/api/v1/auth/logout")
    start(client)
    r = callback(client, "not-the-state")
    assert r.headers["location"] == "/login?google=expired"


def test_phone_app_swaps_code_with_its_verifier(client, configured):
    email = client.get("/api/v1/me").json()["email"]
    client.post("/api/v1/auth/logout")
    verifier = "v" * 64
    state, nonce = start(client, client="mobile", challenge=google.challenge_of(verifier))
    google_claims(configured, nonce, email)
    r = callback(client, state)
    assert r.status_code == 303 and r.headers["location"].startswith("hisaab://google?code=")
    code = parse_qs(urlsplit(r.headers["location"]).query)["code"][0]
    mobile = {"X-Hisaab-Client": "mobile"}
    assert (
        client.post(
            "/api/v1/auth/google/exchange", json={"code": code, "verifier": "x" * 64}, headers=mobile
        ).status_code
        == 401
    )
    r = client.post("/api/v1/auth/google/exchange", json={"code": code, "verifier": verifier}, headers=mobile)
    assert r.status_code == 200 and r.json()["session_token"]
