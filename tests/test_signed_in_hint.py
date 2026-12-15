"""The page-readable hint that someone is signed in: set with the session, cleared at sign-out, never the token."""


def set_cookie_headers(response):
    return [v for k, v in response.headers.multi_items() if k.lower() == "set-cookie"]


def test_sign_in_sets_a_readable_hint_and_sign_out_clears_it(client):
    client.post("/api/v1/auth/logout")
    response = client.post("/api/v1/auth/login", json={"email": "owner@test.np", "password": "Test-password-2026!"})
    assert response.status_code == 200
    cookies = set_cookie_headers(response)
    hint = [c for c in cookies if c.startswith("hisaab_signed_in=")]
    session = [c for c in cookies if c.startswith("hisaab_session=")]
    assert len(hint) == 1 and hint[0].startswith("hisaab_signed_in=1;")
    assert "httponly" not in hint[0].lower()  # the page has to be able to read it
    assert "httponly" in session[0].lower()  # the real session stays out of reach of scripts
    assert client.cookies.get("hisaab_signed_in") == "1"

    cleared = set_cookie_headers(client.post("/api/v1/auth/logout"))
    assert any(c.startswith("hisaab_signed_in=") and "Max-Age=0" in c for c in cleared)
    assert client.cookies.get("hisaab_signed_in") is None
