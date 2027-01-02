from fastapi.testclient import TestClient

from api.config import settings

GOOD = {
    "name": "Sita Shrestha",
    "business": "Shrestha Kirana Pasal",
    "email": "sita@kirana.com.np",
    "phone": "",
    "sells": "Groceries",
    "people": "2-5",
    "plan": "Pro",
    "message": "We bill about 80 customers a day.",
}


def visitor(client, address="203.0.113.7"):
    return TestClient(client.app, client=(address, 50000))


def test_demo_request_is_emailed_with_every_answer(client):
    r = visitor(client).post("/api/v1/demo-requests", json=GOOD)
    assert r.status_code == 202
    (message,) = client.app.state.outbox
    assert message["Subject"] == "Website enquiry: Shrestha Kirana Pasal"
    body = message.get_content()
    for text in ("Sita Shrestha", "sita@kirana.com.np", "Groceries", "2-5", "Pro", "80 customers a day"):
        assert text in body


def test_needs_a_way_to_reach_the_person(client):
    r = visitor(client).post("/api/v1/demo-requests", json={**GOOD, "email": "", "phone": ""})
    assert r.status_code == 422 and "email address or a phone number" in r.text
    assert (
        visitor(client).post("/api/v1/demo-requests", json={**GOOD, "email": "", "phone": "9841234567"}).status_code
        == 202
    )


def test_bad_email_and_unknown_choices_are_refused(client):
    c = visitor(client)
    assert c.post("/api/v1/demo-requests", json={**GOOD, "email": "sita@"}).status_code == 422
    assert c.post("/api/v1/demo-requests", json={**GOOD, "plan": "Enterprise"}).status_code == 422
    assert c.post("/api/v1/demo-requests", json={**GOOD, "extra": "x"}).status_code == 422
    assert client.app.state.outbox == []


def test_line_breaks_cannot_reach_the_subject(client):
    visitor(client).post("/api/v1/demo-requests", json={**GOOD, "business": "Shop\r\nBcc: x@evil.test"})
    (message,) = client.app.state.outbox
    assert "\n" not in message["Subject"] and message["Subject"] == "Website enquiry: Shop Bcc: x@evil.test"


def test_one_address_is_limited(client):
    c = visitor(client, "203.0.113.9")
    codes = [c.post("/api/v1/demo-requests", json=GOOD).status_code for _ in range(6)]
    assert codes == [202] * 5 + [429]
    assert visitor(client, "203.0.113.10").post("/api/v1/demo-requests", json=GOOD).status_code == 202


def test_real_mail_backend_without_an_inbox_says_so(client, monkeypatch):
    monkeypatch.setattr(settings, "mail_backend", "resend")
    monkeypatch.setattr(settings, "demo_request_to", "")
    r = visitor(client).post("/api/v1/demo-requests", json=GOOD)
    assert r.status_code == 503 and "techsangi.com.np" in r.json()["detail"]
    assert client.app.state.outbox == []
