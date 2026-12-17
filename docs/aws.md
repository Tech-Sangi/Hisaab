# Running Hisaab on AWS

Hisaab runs on Vercel today. This folder adds a second way to run it, on AWS, for a few dollars a
month at low traffic. Start with **staging** (demo data on the dev database); production moves
only after staging has been tested and a move has been agreed.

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
2. **A budget alert**, so a mistake can't run up a bill: AWS Console → Billing → Budgets →
   create a monthly cost budget of $10 with an email alert. The first two budgets are free.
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
   --set "MailFrom=Hisaab <no-reply@your-domain>"`), `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`.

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
- The `HisaabDeploy` IAM policy must cover the environment's region (stacks, APIs, schedules, logs and
  `/hisaab/*` parameters are listed per region).
- The first request after a quiet spell is slower (a Lambda cold start, about 1–3 s).

## Deploy from GitHub

`.github/workflows/deploy-staging.yml` deploys staging on every merge to `main` (docs-only changes are skipped)
and checks that `/api/v1/health` reports the database as ready. It signs in to AWS with OpenID Connect,
so no AWS keys are stored in GitHub. Only the `staging` environment of this repository can take the role.

One-time setup, by an account admin:

```sh
aws cloudformation deploy --region us-east-1 --stack-name hisaab-github-deploy \
  --template-file infra/aws/github-deploy-role.yaml --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides DeployPolicyArn=arn:aws:iam::<account-id>:policy/HisaabDeploy  # add CreateProvider=false if the GitHub OIDC provider already exists
aws cloudformation describe-stacks --region us-east-1 --stack-name hisaab-github-deploy \
  --query "Stacks[0].Outputs[?OutputKey=='RoleArn'].OutputValue" --output text
gh variable set AWS_DEPLOY_ROLE_ARN --repo Tech-Sangi/Hisaab --body <RoleArn>
```

Until `AWS_DEPLOY_ROLE_ARN` is set, the workflow is skipped. You can also run it by hand from the Actions tab.

## Alarms

The stack creates three CloudWatch alarms on one SNS topic, `hisaab-<env>-alarms`:

| Alarm | Fires when |
| --- | --- |
| `ApiErrors` | the API Lambda fails 3+ times in 5 minutes (crash, timeout, import error) |
| `WorkerErrors` | the job Lambda fails once |
| `ApiServerErrors` | API Gateway returns 5+ server errors in 5 minutes |

To get emails, deploy with `--set AlarmEmail=you@example.com`, then click the confirmation link AWS sends.
Also set an [AWS Budget](https://console.aws.amazon.com/billing/home#/budgets) (for example $5/month) so a mistake can't cost money unnoticed.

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

## A custom domain (later)

Request a certificate for the domain in ACM in us-east-1, add it and an alias to the
distribution, point the domain's DNS at CloudFront, and deploy with `--set AppUrl=https://<domain>`
so reset emails link to it.
