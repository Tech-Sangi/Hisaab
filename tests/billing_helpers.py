"""Shared helpers for the plan, payment and super admin tests."""

import io
import uuid
from datetime import timedelta

from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select

from api import billing, models as m, totp

PASSWORD = "Test-password-2026!"


def screenshot(color=(30, 120, 60), size=(720, 1280), fmt="PNG", exif=None) -> bytes:
    image = Image.new("RGB", size, color)
    for x in range(0, size[0], 40):  # some structure, so the fingerprint isn't flat
        for y in range(0, size[1], 40):
            image.putpixel((x, y), (255, 255, 255))
    out = io.BytesIO()
    image.save(out, fmt, **({"exif": exif} if exif else {}))
    return out.getvalue()


def db_of(client):
    return client.app.state.session_factory


def tenant_id(client):
    return client.get("/api/v1/me").json()["tenant_id"]


def start(client, plan="pro", period="month", key=None):
    return client.post(
        "/api/v1/billing/requests",
        json={"plan": plan, "period": period},
        headers={"Idempotency-Key": key or str(uuid.uuid4())},
    )


def submitted(client, plan="pro", period="month", image=None):
    r = start(client, plan, period)
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    assert client.post(f"/api/v1/billing/requests/{rid}/paid").status_code == 200
    up = client.put(
        f"/api/v1/billing/requests/{rid}/proof", content=image or screenshot(), headers={"Content-Type": "image/png"}
    )
    assert up.status_code == 200, up.text
    done = client.post(
        f"/api/v1/billing/requests/{rid}/submit", json={"payer_name": "Ram Bahadur", "payer_phone": "9841000000"}
    )
    assert done.status_code == 200, done.text
    return done.json()


def other_company(client, email="other@test.np", company="Other Traders"):
    other = TestClient(client.app)
    r = other.post(
        "/api/v1/auth/register", json={"company": company, "name": "Other Owner", "email": email, "password": PASSWORD}
    )
    assert r.status_code == 201, r.text
    return other


def set_subscription(client, tid, **values):
    with db_of(client).begin() as db:
        sub = billing.subscription(db, tid)
        for key, value in values.items():
            setattr(sub, key, value)


def expire(client, tid):
    set_subscription(client, tid, ends_at=billing.now() - timedelta(minutes=1))


def make_admin(client, email="owner@test.np"):
    """Grant super admin to an existing user; returns the authenticator secret and recovery codes."""
    from api.admin import grant_superadmin

    with db_of(client).begin() as db:
        _, secret, codes = grant_superadmin(db, email, "test")
    return secret, codes


def current_code(secret, offset=0):
    import time

    return totp.code_at(secret, int(time.time() // totp.STEP) + offset)


def step_up(client, secret, offset=0):
    r = client.post("/api/v1/admin/step-up", json={"code": current_code(secret, offset)})
    assert r.status_code == 200, r.text
    return r


def audit_count(client):
    with db_of(client)() as db:
        return len(db.scalars(select(m.PlatformAudit.id)).all())
