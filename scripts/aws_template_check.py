"""Is each stack running the template that is in this repository?

The drift check (scripts/aws_drift.sh) compares AWS with the template a stack was *last deployed* with.
This compares that deployed template with the file here, so a stack deployed from an old branch, or
not redeployed after its template changed, shows up too.

Usage: python scripts/aws_template_check.py <region>:<stack>:<template file> ...
Exits 1 if any stack differs. Comments, `Description` fields (CloudFormation won't deploy a change to
those alone) and `CodeUri` (rewritten to an S3 address by `aws cloudformation package`) are ignored.
"""

import json
import subprocess
import sys

import yaml

IGNORED = {"Description", "CodeUri"}


class CfnLoader(yaml.SafeLoader):
    """Reads CloudFormation's short tags (!Sub, !If, ...) as plain {"Fn::Sub": ...} values."""


def tagged(loader, suffix, node):
    name = "Ref" if suffix == "Ref" else f"Fn::{suffix}"
    if isinstance(node, yaml.ScalarNode):
        value = loader.construct_scalar(node)
        return {name: value.split(".", 1) if suffix == "GetAtt" else value}
    if isinstance(node, yaml.SequenceNode):
        return {name: loader.construct_sequence(node, deep=True)}
    return {name: loader.construct_mapping(node, deep=True)}


CfnLoader.add_multi_constructor("!", tagged)


def meaning(value):
    """The template with ignored keys removed, so only changes that deploy are compared."""
    if isinstance(value, dict):
        return {k: meaning(v) for k, v in value.items() if k not in IGNORED}
    if isinstance(value, list):
        return [meaning(v) for v in value]
    return value


def differences(live, repo, path=""):
    if isinstance(live, dict) and isinstance(repo, dict):
        for key in sorted(set(live) | set(repo)):
            if key not in live:
                yield f"{path}/{key}: only in the repository"
            elif key not in repo:
                yield f"{path}/{key}: only in AWS"
            else:
                yield from differences(live[key], repo[key], f"{path}/{key}")
    elif isinstance(live, list) and isinstance(repo, list) and len(live) == len(repo):
        for i, (left, right) in enumerate(zip(live, repo)):
            name = right.get("Sid", i) if isinstance(right, dict) else i
            yield from differences(left, right, f"{path}[{name}]")
    elif live != repo:
        yield f"{path}: differs"


def deployed_template(region, stack):
    out = subprocess.run(
        [
            "aws",
            "cloudformation",
            "get-template",
            "--region",
            region,
            "--stack-name",
            stack,
            "--template-stage",
            "Original",
            "--query",
            "TemplateBody",
            "--output",
            "json",
        ],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    body = json.loads(out)
    return body if isinstance(body, dict) else yaml.load(body, Loader=CfnLoader)


def main(targets):
    status = 0
    for target in targets:
        region, stack, path = target.split(":", 2)
        with open(path, encoding="utf-8") as f:
            repo = meaning(yaml.load(f, Loader=CfnLoader))
        try:
            live = meaning(deployed_template(region, stack))
        except subprocess.CalledProcessError as error:
            print(f"{stack} ({region}): could not read the deployed template\n  {error.stderr.strip()}")
            print(f"::warning title=Template check failed::Couldn't read the deployed template of {stack}.")
            status = 1
            continue
        found = list(differences(live, repo))
        if not found:
            print(f"{stack} ({region}): runs {path}")
            continue
        status = 1
        print(f"{stack} ({region}): differs from {path}")
        for line in found[:10]:
            print(f"  {line}")
        print(
            f"::warning title=Stack not on the repository template::{stack} ({region}) wasn't deployed from the "
            f"current {path}. Deploy it from main (docs/aws.md)."
        )
    return status


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
