import asyncio
import os

import pytest

from api import lambda_handler as lh

SECRET = "s" * 40


class FakeSSM:
    def __init__(self, values):
        self.values = values

    def get_paginator(self, name):
        assert name == "get_parameters_by_path"
        values = self.values

        class Pages:
            def paginate(self, Path, Recursive, WithDecryption):
                assert WithDecryption and not Recursive
                return [{"Parameters": [{"Name": Path + k, "Value": v} for k, v in values.items()]}]

        return Pages()


def test_load_parameters_fills_the_environment_without_overriding(monkeypatch):
    monkeypatch.setenv("KEEP_ME", "from-env")
    monkeypatch.delenv("HISAAB_TEST_PARAM", raising=False)
    loaded = lh.load_parameters("/hisaab/staging/", FakeSSM({"HISAAB_TEST_PARAM": "x", "KEEP_ME": "from-ssm"}))
    assert loaded == 2
    assert os.environ["HISAAB_TEST_PARAM"] == "x"
    assert os.environ["KEEP_ME"] == "from-env"
    monkeypatch.delenv("HISAAB_TEST_PARAM")
    assert lh.load_parameters("", None) == 0


def call(app, headers):
    sent, seen = [], {}

    async def inner(scope, receive, send):
        seen["client"] = scope.get("client")
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    async def send(message):
        sent.append(message)

    async def receive():
        return {"type": "http.request", "body": b""}

    scope = {
        "type": "http",
        "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
        "client": ("10.0.0.1", 443),
    }
    asyncio.run(lh.CloudFrontOnly(inner, SECRET)(scope, receive, send))
    return sent[0]["status"], seen.get("client")


def test_requests_that_skip_cloudfront_are_refused():
    assert call(None, {})[0] == 403
    assert call(None, {"x-origin-verify": "wrong"})[0] == 403


def test_cloudfront_requests_get_the_viewer_address():
    status, client = call(None, {"x-origin-verify": SECRET, "cloudfront-viewer-address": "203.0.113.9:4567"})
    assert status == 200 and client == ("203.0.113.9", 4567)
    status, client = call(None, {"x-origin-verify": SECRET, "cloudfront-viewer-address": "[2001:db8::1]:80"})
    assert client == ("2001:db8::1", 80)
    assert call(None, {"x-origin-verify": SECRET})[1] == ("10.0.0.1", 443)


def test_api_refuses_to_start_without_a_long_origin_secret(monkeypatch):
    monkeypatch.setattr(lh, "_api", None)
    monkeypatch.delenv("HISAAB_SSM_PREFIX", raising=False)
    monkeypatch.setenv("ORIGIN_SECRET", "short")
    with pytest.raises(RuntimeError, match="ORIGIN_SECRET"):
        lh.handler({}, None)


def http_event(path, headers):
    return {
        "version": "2.0",
        "routeKey": "ANY /api/{proxy+}",
        "rawPath": path,
        "rawQueryString": "",
        "headers": headers,
        "isBase64Encoded": False,
        "requestContext": {
            "http": {
                "method": "GET",
                "path": path,
                "protocol": "HTTP/1.1",
                "sourceIp": "10.0.0.1",
                "userAgent": "test",
            },
            "domainName": "abc.execute-api.us-east-1.amazonaws.com",
            "stage": "$default",
            "requestId": "r1",
        },
    }


def test_health_through_the_lambda_handler(monkeypatch, tmp_path):
    monkeypatch.setattr(lh, "_api", None)
    monkeypatch.delenv("HISAAB_SSM_PREFIX", raising=False)
    monkeypatch.setenv("ORIGIN_SECRET", SECRET)
    from api import main
    from api.main import create_app

    monkeypatch.setattr(main, "app", create_app(f"sqlite:///{tmp_path / 'l.db'}", testing=True))
    # testing=True creates tables only in its lifespan, which Mangum skips; create them here.
    from api import models as m
    from sqlalchemy import create_engine

    m.Base.metadata.create_all(create_engine(f"sqlite:///{tmp_path / 'l.db'}"))
    ok = lh.handler(http_event("/api/v1/health", {"x-origin-verify": SECRET, "host": "x"}), None)
    assert ok["statusCode"] == 200, ok
    assert lh.handler(http_event("/api/v1/health", {"host": "x"}), None)["statusCode"] == 403


def test_worker_drains_the_queue(monkeypatch, tmp_path):
    from api import config

    url = f"sqlite:///{tmp_path / 'w.db'}"
    monkeypatch.setattr(config.settings, "database_url", url)
    monkeypatch.delenv("HISAAB_SSM_PREFIX", raising=False)
    calls = iter([True, True, False])
    monkeypatch.setattr("api.worker.run_one", lambda factory: next(calls))
    assert lh.worker({}, None) == {"jobs": 2}
