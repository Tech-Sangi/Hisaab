from fastapi.testclient import TestClient
from api.main import create_app


def test_api_exposes_readiness(tmp_path):
    with TestClient(create_app(f"sqlite:///{tmp_path / 'db'}", testing=True)) as client:
        response = client.get("/api/v1/health")
        assert response.status_code == 200
        assert response.json()["database"] == "ready"


def test_unknown_api_path_is_a_404_not_the_web_app(client):
    # The web app is served for unknown page paths, but never for API paths (checked on Windows too).
    r = client.get("/api/v1/does-not-exist")
    assert r.status_code == 404 and "html" not in r.headers.get("content-type", "")


def test_health_and_openapi_report_the_release_version(client):
    # One version for the whole release: pyproject.toml, package.json, the health check and the API schema.
    import json
    import tomllib
    from pathlib import Path

    root = Path(__file__).resolve().parents[1]
    release = tomllib.loads((root / "pyproject.toml").read_text(encoding="utf-8"))["project"]["version"]
    assert json.loads((root / "package.json").read_text(encoding="utf-8"))["version"] == release
    assert client.get("/api/v1/health").json()["version"] == release
    assert client.get("/openapi.json").json()["info"]["version"] == release
