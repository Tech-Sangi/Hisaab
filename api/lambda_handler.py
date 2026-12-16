"""AWS Lambda entry points: `handler` serves the API, `worker` runs queued background jobs.

Deployed by infra/aws/template.yaml (see docs/aws.md). Locally and on Vercel this module is
never imported.

Secrets are not in the function's settings. At a cold start they are read from SSM Parameter
Store, every parameter under HISAAB_SSM_PREFIX (for example /hisaab/staging/), and put in the
environment before the app's settings load: /hisaab/staging/DATABASE_URL becomes DATABASE_URL.

The API Gateway address is public, so the API only answers requests that came through
CloudFront: CloudFront adds a secret x-origin-verify header, and anything without it gets a
403. That is also why the viewer address CloudFront passes on (CloudFront-Viewer-Address) can
be trusted for sign-in rate limits.
"""

import hmac
import logging
import os

logger = logging.getLogger("hisaab.lambda")


def load_parameters(prefix, client=None):
    """Copies every SSM parameter under prefix into os.environ (values never logged)."""
    if not prefix:
        return 0
    if client is None:
        import boto3  # part of the Lambda Python runtime; not needed anywhere else

        client = boto3.client("ssm")
    loaded = 0
    for page in client.get_paginator("get_parameters_by_path").paginate(
        Path=prefix, Recursive=False, WithDecryption=True
    ):
        for parameter in page["Parameters"]:
            name = parameter["Name"].rsplit("/", 1)[-1]
            os.environ.setdefault(name, parameter["Value"])
            loaded += 1
    return loaded


class CloudFrontOnly:
    """ASGI middleware: refuses requests that did not come through CloudFront, and gives the app
    the viewer's own address instead of CloudFront's."""

    def __init__(self, app, secret):
        self.app, self.secret = app, secret.encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope.get("headers") or [])
        if not hmac.compare_digest(headers.get(b"x-origin-verify", b""), self.secret):
            await send(
                {"type": "http.response.start", "status": 403, "headers": [(b"content-type", b"application/json")]}
            )
            return await send({"type": "http.response.body", "body": b'{"detail":"Forbidden"}'})
        viewer = headers.get(b"cloudfront-viewer-address", b"").decode(errors="ignore")
        if viewer:
            host, _, port = viewer.rpartition(":")  # "203.0.113.9:4567" or "[2001:db8::1]:4567"
            scope = {**scope, "client": (host.strip("[]"), int(port) if port.isdigit() else 0)}
        return await self.app(scope, receive, send)


_api = None


def _app():
    global _api
    if _api is None:
        load_parameters(os.environ.get("HISAAB_SSM_PREFIX", ""))
        secret = os.environ.get("ORIGIN_SECRET", "")
        if len(secret) < 32:
            raise RuntimeError("ORIGIN_SECRET is missing or shorter than 32 characters; refusing to serve the API.")
        from mangum import Mangum
        from .config import settings
        from .main import app

        if settings.tax_billing_enabled:  # the app's own start-up check; Mangum runs no lifespan here
            raise RuntimeError("Live tax billing is not released.")
        _api = Mangum(CloudFrontOnly(app, secret), lifespan="off")
    return _api


def handler(event, context):
    return _app()(event, context)


def worker(event, context, limit=None):
    """Runs pending background jobs until the queue is empty or time is nearly up."""
    load_parameters(os.environ.get("HISAAB_SSM_PREFIX", ""))
    from . import models as m
    from .config import settings
    from .worker import run_one

    engine, factory = m.database(settings.database_url)
    done = 0
    try:
        while (limit is None or done < limit) and (context is None or context.get_remaining_time_in_millis() > 15000):
            if not run_one(factory):
                break
            done += 1
    finally:
        engine.dispose()
    logger.info("worker_finished jobs=%s", done)
    return {"jobs": done}
