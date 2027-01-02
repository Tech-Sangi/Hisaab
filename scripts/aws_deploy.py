"""Builds Hisaab and deploys it to AWS (infra/aws/template.yaml). See docs/aws.md.

    python scripts/aws_deploy.py --env staging --plan     # build + show what would change, deploy nothing
    python scripts/aws_deploy.py --env staging            # build, migrate, deploy, upload the site

Order, so new code never meets an old schema and a failure keeps the old version live:
1. build the React site (npm run build) and the Lambda package (Linux arm64 wheels, Python 3.12)
2. run `alembic upgrade head` against the environment's database (from SSM, never printed)
3. `aws cloudformation package` + `deploy` the stack
4. upload the site to its S3 bucket and clear CloudFront's cached pages

Needs the AWS CLI signed in, Node and Python. Secrets come from SSM Parameter Store under
/hisaab/<env>/ (DATABASE_URL, ORIGIN_SECRET, AUTH_CHALLENGE_SECRET, ...); docs/aws.md says how
to create them. Nothing here prints a secret.
"""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build" / "lambda"
TEMPLATE = ROOT / "infra" / "aws" / "template.yaml"
PACKAGED = ROOT / "build" / "template.packaged.yaml"
SECRET_PARAMS = {"DATABASE_URL", "ORIGIN_SECRET"}
LAMBDA_EXCLUDE = {"__pycache__", "tests", "test"}


def run(*cmd, env=None, capture=False):
    shell = os.name == "nt" and cmd[0] in {"npm", "aws"}
    result = subprocess.run(list(cmd), cwd=ROOT, env=env, text=True, capture_output=capture, shell=shell, check=False)
    if result.returncode:
        detail = (result.stderr or "")[-800:] if capture else ""
        raise SystemExit(f"Step failed: {' '.join(cmd[:3])} ...\n{detail}")
    return result.stdout if capture else None


# Each environment runs in the region of its database, so every query is a short hop. A stack far from its
# database pays a cross-world round trip per query: staging in us-east-1 with its Mumbai database took
# 16-18 s per sign-in. The live database is in us-east-1; the staging/dev one is in ap-south-1 (Mumbai).
REGIONS = {"staging": "ap-south-1", "production": "us-east-1"}
# Template parameters each environment always deploys with (a --set of the same name wins). Kept here so the
# GitHub deploy, which passes no --set, can't reset them. Staging sends real reset emails through SES as
# Hisaab's own domain, verified in us-east-1; the sender name says it's staging.
STACK_SETTINGS = {
    "staging": [
        "MailBackend=ses",
        "MailDomain=techsangi.com.np",
        "MailFrom=Hisaab staging <no-reply@techsangi.com.np>",
    ],
    # Production on its own address; reset emails link there and come from the same SES domain.
    "production": [
        "MailBackend=ses",
        "MailDomain=techsangi.com.np",
        "MailFrom=Hisaab <no-reply@techsangi.com.np>",
        "DomainName=hisaab.techsangi.com.np",
        "AppUrl=https://hisaab.techsangi.com.np",
    ],
}


def aws(region, *args, capture=True):
    out = run("aws", *args, "--region", region, "--output", "json", capture=capture)
    return json.loads(out) if capture and out and out.strip().startswith(("{", "[")) else out


def parameters(region, env_name):
    """Names of the SSM parameters for this environment, and the two the deploy itself needs."""
    found, token = {}, None
    while True:
        args = ["ssm", "get-parameters-by-path", "--path", f"/hisaab/{env_name}/", "--with-decryption"]
        if token:
            args += ["--next-token", token]
        page = aws(region, *args)
        for parameter in page.get("Parameters", []):
            found[parameter["Name"].rsplit("/", 1)[-1]] = parameter["Value"]
        token = page.get("NextToken")
        if not token:
            return found


def build_site(env_name):
    # Only production may be indexed; staging and previews tell search engines to stay away.
    os.environ["HISAAB_NOINDEX"] = "0" if env_name == "production" else "1"
    run("npm", "ci", "--no-audit", "--no-fund")
    run("npm", "run", "build")


def build_lambda():
    shutil.rmtree(BUILD, ignore_errors=True)
    if BUILD.exists():
        raise SystemExit(f"Could not clear {BUILD}; close anything using it and retry.")
    BUILD.mkdir(parents=True)
    run(
        sys.executable,
        "-m",
        "pip",
        "install",
        "--quiet",
        "--disable-pip-version-check",
        "--platform",
        "manylinux_2_28_aarch64",
        "--platform",
        "manylinux2014_aarch64",
        "--implementation",
        "cp",
        "--python-version",
        "3.12",
        "--only-binary=:all:",
        "--target",
        str(BUILD),
        "-r",
        "requirements.lock.txt",
    )
    shutil.copytree(ROOT / "api", BUILD / "api", ignore=shutil.ignore_patterns(*LAMBDA_EXCLUDE, "*.pyc"))
    # Packages the API never uses on Lambda: the local web server, the migration tool and test tools.
    for name in [
        "uvicorn",
        "uvloop",
        "watchfiles",
        "websockets",
        "httptools",
        "alembic",
        "mako",
        "pytest",
        "_pytest",
        "pytest_cov",
        "coverage",
        "pygments",
        "pypdf",
        "iniconfig",
        "pluggy",
    ]:
        for path in BUILD.glob(f"{name}*"):
            shutil.rmtree(path, ignore_errors=True) if path.is_dir() else path.unlink()
    size = sum(f.stat().st_size for f in BUILD.rglob("*") if f.is_file()) / 1024 / 1024
    if size > 240:
        raise SystemExit(f"Lambda package is {size:.0f} MB; AWS allows 250 MB unzipped.")
    print(f"Lambda package: {size:.0f} MB")


def uses_production_database(url):
    """The same check as Vercel previews (scripts/vercel-build.mjs keeps the fingerprints), so
    unreleased code never touches the client's database."""
    fingerprints = set(
        re.findall(r"'([0-9a-f]{64})'", (ROOT / "scripts" / "vercel-build.mjs").read_text(encoding="utf-8"))
    )
    u = urlsplit(url)
    identity = f"{unquote(u.username or '')}@{u.hostname}:{u.port or 5432}{u.path}"
    return hashlib.sha256(identity.encode()).hexdigest() in fingerprints


def template_resources():
    text = TEMPLATE.read_text(encoding="utf-8").split("\nResources:", 1)[1].split("\nOutputs:", 1)[0]
    return re.findall(r"^  (\w+):\n    Type: ([\w:]+)", text, re.M)


def migrate(database_url):
    run(sys.executable, "-m", "alembic", "upgrade", "head", env={**os.environ, "DATABASE_URL": database_url})


def package(region, stack, artifacts, tries=3):
    """Upload the Lambda package and write the packaged template. The upload has failed once for no lasting reason
    ("Unable to upload artifact", during the 2027-01-01 domain move) and worked when run again, so it is retried."""
    for attempt in range(1, tries + 1):
        try:
            return run(
                "aws",
                "cloudformation",
                "package",
                "--template-file",
                str(TEMPLATE),
                "--s3-bucket",
                artifacts,
                "--s3-prefix",
                stack,
                "--output-template-file",
                str(PACKAGED),
                "--region",
                region,
                capture=True,
            )
        except SystemExit:
            if attempt == tries:
                raise
            print(f"Upload failed; trying again ({attempt + 1}/{tries}).")
            time.sleep(10 * attempt)


def clear_failed_first_deploy(region, stack):
    """A stack whose very first create failed sits in ROLLBACK_COMPLETE: it holds nothing and can only be deleted,
    and every later deploy fails until it is. Any other state (a live stack, even after a failed update) is left
    alone."""
    try:
        status = aws(region, "cloudformation", "describe-stacks", "--stack-name", stack)["Stacks"][0]["StackStatus"]
    except SystemExit:
        return  # not created yet
    if status == "ROLLBACK_COMPLETE":
        print(f"{stack} is left over from a failed first deploy (ROLLBACK_COMPLETE, nothing in it); deleting it.")
        aws(region, "cloudformation", "delete-stack", "--stack-name", stack)
        aws(region, "cloudformation", "wait", "stack-delete-complete", "--stack-name", stack)


def prune_packages(region, stack, artifacts):
    """Delete the Lambda packages of earlier deploys (about 40 MB each, which added up to 2.7 GB). Only the ones the
    stack now runs are kept: a later failed update rolls back to exactly those."""
    keep = set(re.findall(rf"{re.escape(stack)}/[0-9a-f]{{32}}", PACKAGED.read_text()))
    if not keep:
        return  # couldn't tell what is in use, so delete nothing
    listing = aws(region, "s3api", "list-objects-v2", "--bucket", artifacts, "--prefix", f"{stack}/")
    old = [o["Key"] for o in listing.get("Contents", []) if o["Key"].split(".")[0] not in keep]
    for key in old:
        aws(region, "s3api", "delete-object", "--bucket", artifacts, "--key", key)
    if old:
        print(f"Removed {len(old)} old Lambda package(s).")


def deploy(region, env_name, stack, artifacts, params, overrides, plan):
    package(region, stack, artifacts)
    args = [
        "cloudformation",
        "deploy",
        "--template-file",
        str(PACKAGED),
        "--stack-name",
        stack,
        "--capabilities",
        "CAPABILITY_IAM",
        "CAPABILITY_AUTO_EXPAND",
        "--no-fail-on-empty-changeset",
        "--tags",
        "app=hisaab",
        f"env={env_name}",
        "--parameter-overrides",
        f"EnvName={env_name}",
        f"OriginSecret={params['ORIGIN_SECRET']}",
        *overrides,
    ]
    if plan:
        args.append("--no-execute-changeset")
    aws(region, *args, capture=True)
    if plan:
        changes = aws(region, "cloudformation", "list-change-sets", "--stack-name", stack)["Summaries"]
        latest = sorted(changes, key=lambda c: c["CreationTime"])[-1]
        detail = aws(
            region,
            "cloudformation",
            "describe-change-set",
            "--stack-name",
            stack,
            "--change-set-name",
            latest["ChangeSetName"],
        )
        print("\nPlanned changes (nothing has been changed):")
        for change in detail.get("Changes", []):
            c = change["ResourceChange"]
            print(f"  {c['Action']:<8} {c['ResourceType']:<45} {c['LogicalResourceId']}")
        print(f"\nTo apply: python scripts/aws_deploy.py --env {env_name} --region {region}")
        return None
    outputs = aws(region, "cloudformation", "describe-stacks", "--stack-name", stack)["Stacks"][0]["Outputs"]
    return {o["OutputKey"]: o["OutputValue"] for o in outputs}


def stack_outputs(region, stack):
    try:
        stacks = aws(region, "cloudformation", "describe-stacks", "--stack-name", stack)["Stacks"]
    except SystemExit:
        return None  # not created yet
    return {o["OutputKey"]: o["OutputValue"] for o in stacks[0].get("Outputs", [])} or None


def upload_site(region, out):
    bucket = out["SiteBucketName"]
    # Hashed files under assets/ never change, so browsers may keep them for a year.
    run(
        "aws",
        "s3",
        "sync",
        "dist/assets",
        f"s3://{bucket}/assets",
        "--cache-control",
        "public,max-age=31536000,immutable",
        "--region",
        region,
        capture=True,
    )
    # Screenshots change rarely: browsers keep them a day.
    run(
        "aws",
        "s3",
        "sync",
        "dist/site",
        f"s3://{bucket}/site",
        "--cache-control",
        "public,max-age=86400",
        "--region",
        region,
        capture=True,
    )
    # Pages, sitemap, robots.txt and llms.txt: browsers always re-check, while CloudFront serves them from its edge for
    # five minutes instead of asking S3 in us-east-1 every time. Each deploy clears CloudFront (/* below), so a new
    # version is live at once.
    run(
        "aws",
        "s3",
        "sync",
        "dist",
        f"s3://{bucket}",
        "--delete",
        "--exclude",
        "assets/*",
        "--exclude",
        "site/*",
        "--cache-control",
        "public,max-age=0,s-maxage=300",
        "--region",
        region,
        capture=True,
    )
    aws(
        region,
        "cloudfront",
        "create-invalidation",
        "--distribution-id",
        out["DistributionId"],
        "--paths",
        "/*",
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--env", default="staging")
    parser.add_argument(
        "--region", help="AWS region; defaults to the one next to that environment's database (REGIONS)"
    )
    parser.add_argument("--plan", action="store_true", help="build and list the changes; deploy nothing")
    parser.add_argument("--skip-build", action="store_true")
    parser.add_argument(
        "--set",
        action="append",
        default=[],
        metavar="Key=Value",
        help="extra template parameter, e.g. MailBackend=resend",
    )
    args = parser.parse_args(argv)
    if args.env == "production" and not args.plan and os.environ.get("HISAAB_CONFIRM_PRODUCTION") != "yes":
        raise SystemExit("Deploying production needs HISAAB_CONFIRM_PRODUCTION=yes.")

    args.region = args.region or REGIONS.get(args.env, "us-east-1")
    account = aws(args.region, "sts", "get-caller-identity")["Account"]
    stack, artifacts = f"hisaab-{args.env}", f"hisaab-deploy-{account}-{args.region}"
    params = parameters(args.region, args.env)
    missing = SECRET_PARAMS - params.keys()
    if missing:
        raise SystemExit(
            f"Missing SSM parameters under /hisaab/{args.env}/: {', '.join(sorted(missing))}. See docs/aws.md."
        )

    if not args.skip_build:
        build_site(args.env)
        build_lambda()
    if args.env != "production" and any(
        uses_production_database(params[k]) for k in ("DATABASE_URL", "MIGRATION_DATABASE_URL") if k in params
    ):
        raise SystemExit(
            f"/hisaab/{args.env}/DATABASE_URL points at the PRODUCTION database. Use the staging/dev database."
        )
    try:
        aws(args.region, "s3api", "head-bucket", "--bucket", artifacts)
    except SystemExit:
        if args.plan:
            print(
                f"The private deploy bucket {artifacts} does not exist yet. A real deploy creates it, then these resources:"
            )
            for name, kind in template_resources():
                print(f"  Add      {kind:<45} {name}")
            return
        aws(args.region, "s3", "mb", f"s3://{artifacts}", capture=True)
        aws(
            args.region,
            "s3api",
            "put-public-access-block",
            "--bucket",
            artifacts,
            "--public-access-block-configuration",
            "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true",
        )
    if not args.plan:
        # Migrations need a direct or session connection; the API uses the transaction pooler.
        migrate(params.get("MIGRATION_DATABASE_URL") or params["DATABASE_URL"])
    overrides = list(args.set)
    given = {o.split("=", 1)[0] for o in overrides}
    overrides += [s for s in STACK_SETTINGS.get(args.env, []) if s.split("=", 1)[0] not in given]
    if not args.plan:
        clear_failed_first_deploy(args.region, stack)
    current = stack_outputs(args.region, stack)
    if current and not any(o.startswith("AppUrl=") for o in overrides):
        overrides.append(f"AppUrl={current['SiteUrl']}")  # links in emails point at the site
    out = deploy(args.region, args.env, stack, artifacts, params, overrides, args.plan)
    if out and not current and not any(o.startswith("AppUrl=") for o in overrides):
        # First deploy: the site's address only exists now, so set it with a quick second pass.
        out = deploy(args.region, args.env, stack, artifacts, params, overrides + [f"AppUrl={out['SiteUrl']}"], False)
    if out:
        upload_site(args.region, out)
        prune_packages(args.region, stack, artifacts)
        print(f"\nDeployed {stack}: {out['SiteUrl']}")


if __name__ == "__main__":
    main()
