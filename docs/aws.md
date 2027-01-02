# Running Hisaab on AWS

Hisaab runs on AWS: **staging** (ap-south-1, demo data on the dev database) and, from January 2027,
**production** (us-east-1, next to the live Supabase database, at https://hisaab.techsangi.com.np).
Vercel served production until then.

## What gets built

```
Browser ──HTTPS──> CloudFront ──/api/*──> API Gateway (HTTP API) ──> Lambda: FastAPI ──> PostgreSQL
                       │                                                                (Supabase now,
                       └── everything else ──> S3: the built React app                    Neon later)
EventBridge Scheduler ── every 15 min ──> Lambda: background jobs (imports, insights, PDFs)
```

| Piece | Why |
|---|---|
| CloudFront | One HTTPS domain for the site and the API, so sign-in cookies and the CSP work as on Vercel. Free allowance: 1 TB out, 10 M requests a month |
| S3 (private) | The built site. Only CloudFront can read it (origin access control) |
| API Gateway HTTP API | Entry to the API, about $1 per million requests. Throttled to 25 requests/s (burst 50) to protect the database and the bill |
| Lambda (Python 3.12, arm64, 512 MB) | The FastAPI app through Mangum. Free allowance: 1 M requests and 400,000 GB-seconds a month |
| SSM Parameter Store | Secrets (standard parameters are free). The function reads them at a cold start |
| CloudWatch Logs | 30 days of logs |

Deliberately **not** used, because each costs money every hour whether anyone uses the site or
not: VPC, NAT gateway, VPC endpoints, RDS/Aurora, RDS Proxy, public IPv4 addresses. The database
stays outside AWS and is reached over TLS.

## Security

- The API Gateway address is public, but the API answers only requests that came through
  CloudFront: CloudFront adds a secret `x-origin-verify` header (`ORIGIN_SECRET`), and anything
  without it gets `403`. Because of that, the viewer address CloudFront passes on
  (`CloudFront-Viewer-Address`) is trusted for sign-in rate limits.
- Rate-limit counters are shared through the database (`SHARED_RATE_LIMITS=true`), since many
  Lambda copies serve one site. The proof-of-work sign-in check is on (`AUTH_CHALLENGE=true`).
- The site bucket blocks all public access, is encrypted, and refuses plain HTTP.
- The same security headers as `vercel.json` (CSP, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`) plus HSTS.
- Each function may read only its own environment's parameters (`/hisaab/<env>/`).
- No secret is in the repository, the template or the function's settings.
- `scripts/aws_deploy.py` refuses to run a non-production deploy against the production
  database (the same fingerprints as Vercel previews), and a production deploy needs
  `HISAAB_CONFIRM_PRODUCTION=yes`.

## One-time setup

1. **AWS CLI** signed in (`aws sts get-caller-identity`). Each environment runs in **the region of its
   database**, so each query is a short hop: staging in **ap-south-1** (Mumbai, next to the Supabase dev
   database), production in **us-east-1** (next to the live database). `scripts/aws_deploy.py` picks the
   region from `REGIONS`. A stack far from its database pays a round trip across the world per query:
   staging in us-east-1 with its Mumbai database took 16–18 s per sign-in.
2. **The account stack** (`infra/aws/account.yaml`), once per AWS account, by an administrator. It creates
   the `hisaab-deployer` policy (everything a deploy needs, limited to `hisaab-*` names), two monthly cost
   budgets with email warnings (the first two budgets in an account are free) and, if asked, the email domain:

   ```powershell
   aws cloudformation deploy --region us-east-1 --stack-name hisaab-account `
     --template-file infra/aws/account.yaml --capabilities CAPABILITY_NAMED_IAM `
     --parameter-overrides AlertEmail=<you@example.com> DeployUserName=<your IAM user> MailDomain=<your-domain>
   ```

   Leave `MailDomain` out if the account already has that SES identity (as the current account does for
   `techsangi.com.np`, which other projects share). Don't add stack-wide `--tags`: they would need tag
   permissions on the budgets. To change a budget amount, deploy again with `BudgetWarnUsd=` / `BudgetCeilingUsd=`.
3. **Secrets**, typed by you, never pasted into chats or files. In PowerShell:

   ```powershell
   $p = "/hisaab/staging"; $region = "ap-south-1"   # us-east-1 for production
   # Supabase dev database, Connect > Transaction pooler (port 6543): what the API uses
   aws ssm put-parameter --region $region --type SecureString --name "$p/DATABASE_URL" --value (Read-Host "Transaction pooler URL")
   # Same database, Connect > Session pooler (port 5432): what migrations use
   aws ssm put-parameter --region $region --type SecureString --name "$p/MIGRATION_DATABASE_URL" --value (Read-Host "Session pooler URL")
   # Random values the deploy and the app need
   $r = { -join ((1..48) | % { [char](Get-Random -InputObject ([char[]]'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789')) }) }
   aws ssm put-parameter --region $region --type SecureString --name "$p/ORIGIN_SECRET" --value (& $r)
   aws ssm put-parameter --region $region --type SecureString --name "$p/AUTH_CHALLENGE_SECRET" --value (& $r)
   ```

   Optional, as on Vercel: `RESEND_API_KEY` (then deploy with `--set MailBackend=resend
   --set "MailFrom=Hisaab <no-reply@your-domain>"`).

   **AI (Nebius Token Factory)**, set on staging on 2026-12-23. The key is a secret you type; the rest are plain
   `String` parameters. The model and prices were chosen with `scripts/assistant_eval.py` (60 cases: 98% correct,
   about $0.0007 a request); prices are USD per million tokens from Nebius's `/v1/models?verbose=true`.

   ```powershell
   aws ssm put-parameter --region $region --type SecureString --name "$p/AI_API_KEY" --value (Read-Host "Nebius API key") --overwrite
   aws ssm put-parameter --region $region --type String --name "$p/AI_BASE_URL" --value "https://api.tokenfactory.nebius.com/v1" --overwrite
   aws ssm put-parameter --region $region --type String --name "$p/AI_MODEL" --value "deepseek-ai/DeepSeek-V4.1-Flash-1017" --overwrite
   aws ssm put-parameter --region $region --type String --name "$p/AI_AGENT_ENABLED" --value "true" --overwrite
   aws ssm put-parameter --region $region --type String --name "$p/AI_PRICE_INPUT" --value "0.3" --overwrite
   aws ssm put-parameter --region $region --type String --name "$p/AI_PRICE_CACHED" --value "0.006" --overwrite
   aws ssm put-parameter --region $region --type String --name "$p/AI_PRICE_OUTPUT" --value "1.2" --overwrite
   ```

   The function reads parameters at a cold start, so a change applies after the next deploy. Each company's
   Owner still turns the assistant on in **Settings → Assistant**.

## Deploy

```powershell
python scripts/aws_deploy.py --env staging --plan   # builds, lists what would be created; changes nothing
python scripts/aws_deploy.py --env staging          # builds, migrates, deploys, uploads the site
```

The real deploy, in order, so a failure leaves the old version live:
1. builds the React site and the Lambda package (Linux arm64 wheels, about 120 MB unzipped)
2. creates the private deploy bucket `hisaab-deploy-<account>-<region>` if needed
3. runs `alembic upgrade head` on the environment's database
4. deploys the `hisaab-staging` CloudFormation stack
5. uploads the site (hashed files cached for a year, `index.html` always re-checked) and clears
   CloudFront's copy of `index.html`

It prints the site's address at the end (`https://<id>.cloudfront.net`).

## Check it

- `https://<address>/api/v1/health` shows `"database":"ready"`.
- The API Gateway address itself answers `403` (requests must come through CloudFront).
- Sign in, post an invoice, print a PDF, reload a deep link such as `/sales`.
- Logs: `aws logs tail /aws/lambda/<ApiFunctionName> --region ap-south-1 --since 10m` (staging).
- The `hisaab-deployer` policy covers the two regions given to the account stack (`StagingRegion`,
  `ProductionRegion`). To run an environment elsewhere, deploy the account stack again with the new region.
- The first request after a quiet spell is slower (a Lambda cold start, about 1–3 s).

## Deploy from GitHub

`.github/workflows/deploy-staging.yml` deploys staging on every merge to `main` (docs-only changes are skipped)
and checks that `/api/v1/health` reports the database as ready. It signs in to AWS with OpenID Connect,
so no AWS keys are stored in GitHub. Only the `staging` environment of this repository can take the role.

One-time setup, by an account admin:

```sh
aws cloudformation deploy --region us-east-1 --stack-name hisaab-github-deploy \
  --template-file infra/aws/github-deploy-role.yaml --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides DeployPolicyArn=arn:aws:iam::<account-id>:policy/hisaab-deployer  # add CreateProvider=false if the GitHub OIDC provider already exists
aws cloudformation describe-stacks --region us-east-1 --stack-name hisaab-github-deploy \
  --query "Stacks[0].Outputs[?OutputKey=='RoleArn'].OutputValue" --output text
gh variable set AWS_DEPLOY_ROLE_ARN --repo Tech-Sangi/Hisaab --body <RoleArn>
```

Until `AWS_DEPLOY_ROLE_ARN` is set, the workflow is skipped. You can also run it by hand from the Actions tab.

### Keeping AWS and the code the same

Every AWS change goes through `infra/aws` and a pull request, never the console, so the templates stay the
whole truth and a move to another account stays a list of commands.
- CI runs `cfn-lint` on every template, so a broken one fails before it deploys.
- After each staging deploy, `scripts/aws_drift.sh` asks CloudFormation to compare the live `hisaab-staging`,
  `hisaab-account` and `hisaab-github-deploy` stacks with their templates. A difference shows as an
  "AWS differs from infra/aws" warning on the run, naming the resource and setting. Then either put the
  change in the template or deploy again to undo it. Run it by hand the same way:
  `bash scripts/aws_drift.sh ap-south-1:hisaab-staging us-east-1:hisaab-account us-east-1:hisaab-github-deploy`.
- The drift check can't see a stack that was deployed from the wrong copy of its template, so
  `scripts/aws_template_check.py` also compares each stack's deployed template with the file in the
  repository (ignoring comments, `Description` fields and `CodeUri`), after every deploy and by hand:
  `python scripts/aws_template_check.py us-east-1:hisaab-account:infra/aws/account.yaml`.
- `hisaab-account` and `hisaab-github-deploy` are deployed by hand (they change permissions), so after
  changing `account.yaml` or `github-deploy-role.yaml`, deploy them **from an up-to-date `main`**
  (`git fetch` first) with the commands above, in the same PR.

## Alarms

The stack creates three CloudWatch alarms on one SNS topic, `hisaab-<env>-alarms`:

| Alarm | Fires when |
| --- | --- |
| `ApiErrors` | the API Lambda fails 3+ times in 5 minutes (crash, timeout, import error) |
| `WorkerErrors` | the job Lambda fails once |
| `ApiServerErrors` | API Gateway returns 5+ server errors in 5 minutes |

To get emails, deploy with `--set AlarmEmail=you@example.com`, then click the confirmation link AWS sends.
Cost warnings come from the two budgets in the account stack (`hisaab-cost-<amount>-usd`).

## Roll back or remove

- Bad code: check out the previous commit and deploy again. The stack keeps working while a
  deploy runs, and CloudFormation rolls back a failed one by itself.
- A migration is not undone by redeploying old code. Migrations are written to work with the
  previous release, and the database is backed up nightly.
- Remove staging completely: empty the site bucket, then
  `aws cloudformation delete-stack --stack-name hisaab-staging --region ap-south-1`.

## Cost at low traffic

About $1–3 a month for 20–100 users: API Gateway requests and logs; Lambda, CloudFront and S3
stay inside the free allowances. The database is billed by its own provider (Supabase Free: $0).
Check the AWS bill after the first week.

## Move to another AWS account

Everything on AWS is code, so a new account is a list of commands, not console work. What can't be code is
marked **by hand**. Do it in this order and check each step before the next. The old account keeps running
until the last step, so there is no downtime for staging beyond the app update.

| # | Step | How |
|---|---|---|
| 1 | Sign in to the new account as an admin | `aws sts get-caller-identity` shows the new account id |
| 2 | Account stack | "One-time setup" step 2, with `MailDomain=<domain>` if the new account will send the emails |
| 3 | **By hand:** SES production access | New accounts can only email verified addresses. Console → SES → Account dashboard → Request production access (transactional, password resets). AWS usually answers within a day |
| 4 | **By hand:** DNS for email | Add the `DkimRecords` (3 CNAMEs) and `MailFromRecords` (MX + TXT) outputs of the account stack at the DNS host (Cloudflare today, "DNS only", not proxied). Then `aws sesv2 get-email-identity --region us-east-1 --email-identity <domain>` shows `"DkimAttributes": {"Status": "SUCCESS"...}` |
| 5 | **By hand:** secrets | "One-time setup" step 3, typed into the new account. Generate new `ORIGIN_SECRET` and `AUTH_CHALLENGE_SECRET`; never copy secrets through files or chats |
| 6 | GitHub deploy role | "Deploy from GitHub": `CreateProvider=true` unless the new account already has the GitHub provider, and the new `DeployPolicyArn`. Then set `AWS_DEPLOY_ROLE_ARN` to the new role |
| 7 | Deploy | `python scripts/aws_deploy.py --env staging`. It creates the deploy bucket, migrates and prints the new site address |
| 8 | Check | "Check it" above, plus Forgot password on the new site: the email arrives and its link opens the new address |
| 9 | Point the app at it | Set the new address in `mobile/app.json` (`extra.stagingApiUrl`) and `mobile/eas.json` (preview `EXPO_PUBLIC_API_URL`), merge, and build a new APK. Apps already installed keep calling the old address until they update, so keep the old stack up until then |
| 10 | Remove the old account's copy | Empty the old site bucket, delete `hisaab-staging`, `hisaab-github-deploy` and `hisaab-account`, and delete the old `/hisaab/*` parameters |

The database isn't on AWS, so a move between AWS accounts doesn't touch it. To move the database too,
restore the newest backup ("Backups" below) into the new database before step 5, and
put the new connection strings in step 5.

Outside AWS, and not part of a move: Cloudflare DNS (step 4), Supabase, Expo (EAS builds and updates), Sentry
and the GitHub repository settings.

## Production

- Stack `hisaab-production` in us-east-1, on the live Supabase database (parameters under `/hisaab/production/`).
- Its own address comes from `DomainName` (set in `scripts/aws_deploy.py` `STACK_SETTINGS`): the stack makes an ACM
  certificate and adds the alias to CloudFront. The first deploy waits until the certificate's DNS check record
  (a CNAME shown in the stack events and in ACM) is added at Cloudflare. Then point `hisaab` at the stack's
  `CloudFrontDomain` output, as a CNAME with the proxy off ("DNS only").
- **Every merge to Tech-Sangi/Hisaab main goes live by itself**: pull request with green CI → merge → *Deploy
  staging* (deploy, health and page checks) → *Deploy production* (`.github/workflows/deploy-production.yml`),
  which deploys the exact commit staging checked. It backs up the live database and checks the restore first;
  a failed backup, staging deploy or check stops it, and a failed deploy leaves the old version live. It never
  deploys a commit older than the live one. Changes to docs only (`**.md`, `docs/**`) deploy nothing.
  To deploy by hand anyway: **Actions > Deploy production > Run workflow**.
- The deploy clears up after itself: a stack left empty by a failed first create (`ROLLBACK_COMPLETE`) is
  deleted, a failed package upload is retried, and Lambda packages older than the running one are removed from
  the deploy bucket.
- By hand from a computer (same order, no backup): `$env:HISAAB_CONFIRM_PRODUCTION="yes"; python scripts/aws_deploy.py --env production`
- Reset emails go through SES as `no-reply@techsangi.com.np`.

## Backups

All of Hisaab's data, payment screenshots included, is in the database; the site bucket only holds the built
site, which any deploy rebuilds. `.github/workflows/backup.yml` dumps the live database **every hour** and before
every production deploy, encrypts it (`BACKUP_ENCRYPTION_KEY`), restores it into a throwaway server and checks
it (record counts, balanced books, stock). A failed backup opens an issue labelled `backup-failed`.

| Copy | Where | Kept |
|---|---|---|
| Hourly | S3 `techsangi-hisaab-backups-<account>` in ap-south-1, `hourly/` | 15 days |
| Nightly (02:00 Nepal time) | same bucket, `nightly/`, and a GitHub workflow artifact | 400 days (artifact 30) |
| Before each production deploy | same bucket, `predeploy/`, and an artifact | 90 days (artifact 30) |

The bucket (`infra/aws/backups.yaml`, stack `hisaab-backups`, deployed by hand) is in another region from the
database and uses Object Lock in compliance mode: no one can delete or change a backup for 14 days, not even
the root user. GitHub writes through the role `hisaab-backup-writer`, which can only add files. Repository
variables `BACKUP_ROLE_ARN` and `BACKUP_BUCKET` hold the stack's outputs.

```powershell
aws cloudformation deploy --region ap-south-1 --stack-name hisaab-backups --template-file infra/aws/backups.yaml --capabilities CAPABILITY_NAMED_IAM
```

**Restore**: download a file (`aws s3 cp s3://<bucket>/hourly/<date>/<file> .`, as an admin), then on a
PostgreSQL server you can create databases on, run it with `BACKUP_PG_TOOLS=local`, `DATABASE_URL` pointing at
that server and `ENCRYPTION_KEY` set to the backup key:
`python scripts/backup.py verify-restore <file> --database hisaab_restore_<date>`. It restores into that new
database (never over an existing one) and checks it the same way the workflow does; then point
`/hisaab/production/DATABASE_URL` and `MIGRATION_DATABASE_URL` at it and redeploy. See also
`docs/operations.md`.

**What can still be lost**: entries made after the last hourly backup, if the Supabase database itself were
lost. Supabase Free keeps no backups of its own. Point-in-time recovery (Supabase Pro plus its PITR add-on)
would bring that to minutes, at a monthly cost.

**Keep offline, in a password manager**: `BACKUP_ENCRYPTION_KEY` (without it no backup opens) and
`BILLING_SECRET_KEY` from `/hisaab/production/` (without it the payment screenshots in a restored database
can't be read).
