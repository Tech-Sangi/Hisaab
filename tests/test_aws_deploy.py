"""scripts/aws_deploy.py's unattended-deploy safety: old packages pruned, a failed first create cleared."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import aws_deploy

LIVE = "f3f34da5e7e431b76469c8291e79494b"
OLD = "d1c58a4ff069a924afebe85ddc058d80"


def fake_aws(responses, calls):
    def aws(region, *args, capture=True):
        calls.append(args)
        for prefix, reply in responses.items():
            if args[: len(prefix)] == prefix:
                if isinstance(reply, BaseException):
                    raise reply
                return reply
        return {}

    return aws


def test_prune_keeps_only_the_package_the_stack_runs(tmp_path, monkeypatch):
    packaged = tmp_path / "packaged.yaml"
    packaged.write_text(f"CodeUri: s3://bucket/hisaab-production/{LIVE}\n")
    monkeypatch.setattr(aws_deploy, "PACKAGED", packaged)
    calls = []
    listing = {"Contents": [{"Key": f"hisaab-production/{LIVE}"}, {"Key": f"hisaab-production/{OLD}"}]}
    monkeypatch.setattr(aws_deploy, "aws", fake_aws({("s3api", "list-objects-v2"): listing}, calls))
    aws_deploy.prune_packages("us-east-1", "hisaab-production", "bucket")
    deleted = [c[-1] for c in calls if c[:2] == ("s3api", "delete-object")]
    assert deleted == [f"hisaab-production/{OLD}"]


def test_prune_deletes_nothing_when_it_cannot_tell_what_is_live(tmp_path, monkeypatch):
    packaged = tmp_path / "packaged.yaml"
    packaged.write_text("CodeUri: ../../build/lambda\n")
    monkeypatch.setattr(aws_deploy, "PACKAGED", packaged)
    calls = []
    monkeypatch.setattr(aws_deploy, "aws", fake_aws({}, calls))
    aws_deploy.prune_packages("us-east-1", "hisaab-production", "bucket")
    assert calls == []


@pytest.mark.parametrize(
    "status, deleted",
    [("ROLLBACK_COMPLETE", True), ("UPDATE_ROLLBACK_COMPLETE", False), ("UPDATE_COMPLETE", False)],
)
def test_only_an_empty_failed_first_create_is_deleted(monkeypatch, status, deleted):
    calls = []
    reply = {"Stacks": [{"StackStatus": status}]}
    monkeypatch.setattr(aws_deploy, "aws", fake_aws({("cloudformation", "describe-stacks"): reply}, calls))
    aws_deploy.clear_failed_first_deploy("us-east-1", "hisaab-production")
    assert any(c[:2] == ("cloudformation", "delete-stack") for c in calls) is deleted


def test_no_stack_yet_is_fine(monkeypatch):
    calls = []
    monkeypatch.setattr(aws_deploy, "aws", fake_aws({("cloudformation", "describe-stacks"): SystemExit(1)}, calls))
    aws_deploy.clear_failed_first_deploy("us-east-1", "hisaab-production")
    assert len(calls) == 1


def test_package_upload_is_retried(monkeypatch):
    tries = []

    def run(*cmd, env=None, capture=False):
        tries.append(cmd)
        if len(tries) < 2:
            raise SystemExit("Unable to upload artifact")
        return ""

    monkeypatch.setattr(aws_deploy, "run", run)
    monkeypatch.setattr(aws_deploy.time, "sleep", lambda s: None)
    aws_deploy.package("us-east-1", "hisaab-production", "bucket")
    assert len(tries) == 2
