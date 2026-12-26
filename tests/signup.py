"""Self sign-up in tests: ask for the emailed code, read it from the outbox, and confirm it.
Returns the confirm response (201 with the signed-in user), or the first response if no code was sent."""

import re


def code_for(client, email: str) -> str | None:
    for message in reversed(client.app.state.outbox):
        if message["To"].lower() == email.lower() and message["Subject"].endswith("is your Hisaab code"):
            return re.match(r"\d{6}", message["Subject"]).group()
    return None


def register(client, payload: dict, **kwargs):
    first = client.post("/api/v1/auth/register", json=payload, **kwargs)
    code = code_for(client, payload["email"]) if first.status_code == 202 else None
    if code is None:
        return first
    return client.post("/api/v1/auth/register/confirm", json={"email": payload["email"], "code": code}, **kwargs)
