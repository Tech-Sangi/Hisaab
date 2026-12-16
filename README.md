# Hisaab

**Bookkeeping, billing and stock for small trading businesses in Nepal.**
Hisaab (हिसाब, "the accounts") lets a shop or wholesaler record sales, purchases, payments and stock,
and get a trial balance, profit and loss and balance sheet that always add up. It works in English and
Nepali, with Bikram Sambat (BS) dates and Nepal's fiscal year.

[![Verify Hisaab](https://github.com/Tech-Sangi/Hisaab/actions/workflows/ci.yml/badge.svg)](https://github.com/Tech-Sangi/Hisaab/actions/workflows/ci.yml)

> **Status: pilot.** Hisaab is in a supervised pilot and is a capstone project of the Tech Sangi team.
> It is **not IRD-approved billing software**: VAT/tax invoices and CBMS submission are switched off, and the
> app refuses to start if `TAX_BILLING_ENABLED` is turned on.

| Overview | New sale (phone) |
| --- | --- |
| ![Dashboard on a desktop screen](shots/overview-1440.png) | ![Entering a sale on a 360 px phone screen](shots/new-sale-360.png) |

## What it does

- **Sales and purchases:** quotations, invoices, cash sales, purchase orders, goods receipts, supplier bills, returns linked to the original document, and expenses.
- **Money owed:** customer and supplier ledgers, partial payments, advances, statements and aging.
- **Stock:** perpetual inventory with weighted-average cost, pack sizes, several warehouses, transfers and adjustments.
- **Reports:** trial balance, profit and loss, balance sheet, cash movement, product margins, CSV export and printable bilingual PDFs.
- **Safe books:** posted entries can't be edited or deleted. Mistakes are corrected with reversals, every journal must balance, and the database itself enforces this with triggers.
- **Teams:** five roles, per-company data isolation, fiscal-period locks, an audit trail and password reset by email.
- **Imports:** CSV templates for products, contacts, opening stock and opening balances, with preview before anything is saved.

Full list and accounting rules: [docs/features.md](docs/features.md).

## Quick start (Docker)

You need Git and Docker Desktop.

```sh
git clone https://github.com/Tech-Sangi/Hisaab.git
cd Hisaab
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
docker compose up -d --build --wait
```

Open <http://127.0.0.1:8008> and sign in with the demo owner **`owner@hisaab.demo` / `Hisaab-demo-2026!`**.
API docs are at <http://127.0.0.1:8008/docs>. Migrations and the demo company are set up automatically.

Running without Docker, every setting, and how to run the tests: [docs/development.md](docs/development.md).

## How it's built

| Layer | Technology |
| --- | --- |
| Interface | React 19, TypeScript, Vite, TanStack Query; types generated from the API's OpenAPI schema |
| API | Python 3.11+, FastAPI, SQLAlchemy 2, Alembic, reportlab for PDFs |
| Database | PostgreSQL 17, with triggers that guard the ledger |
| Background jobs | A database-backed job queue (PDFs, imports, insights), run by `api.worker` |
| Tests | pytest (SQLite and PostgreSQL), Playwright browser tests, GitHub Actions CI |

### Where it runs

| Environment | Hosting | Database |
| --- | --- | --- |
| Live pilot | Vercel, deployed from a fork. Releases are manual and the fork is held at a reviewed version | Supabase Postgres (us-east-1) |
| Staging | AWS: CloudFront + S3 for the site, API Gateway + Lambda for the API, EventBridge for jobs, SSM for secrets | Supabase Postgres (dev project) |
| Your machine | Docker Compose (API, worker, Postgres) | Local Postgres container |

```
Browser ─► CloudFront ─┬─► S3 (React build)
                       └─► /api/* ─► API Gateway ─► Lambda (FastAPI) ─► PostgreSQL
                                     EventBridge ─► Lambda (job worker) ─┘
```

The AWS setup, its security choices, cost and rollback steps are in [docs/aws.md](docs/aws.md). The whole stack is
one template, [infra/aws/template.yaml](infra/aws/template.yaml), deployed with `python scripts/aws_deploy.py --env staging`.

### Scaling and cost

Nothing in the AWS stack runs while idle, so cost follows use. There's no VPC or NAT gateway; Lambda reaches
the database through Supabase's transaction pooler. At pilot traffic the AWS part fits in the free tier.

The limit that matters first is **database storage**. A nightly job (`.github/workflows/backup.yml` +
`scripts/db_usage.py`) measures it. In December 2026 the live database used 13 MB of Supabase Free's
500 MB and grew about 0.7 MB per company per month. At that rate, about 50 active companies fill 70% in roughly a
year. The job opens a GitHub issue at 70%. The next step is plain Postgres with more room (Neon pay-as-you-go or Supabase Pro),
moved by dump and restore with no code changes.

## Repository layout

| Path | Contents |
| --- | --- |
| `api/` | FastAPI app: routes, accounting engine, reports, jobs, insights, `lambda_handler.py` for AWS |
| `web/` | React interface, the public site (`web/site.tsx`: landing and feature pages) and generated API types |
| `migrations/` | Alembic database migrations |
| `tests/`, `e2e/` | pytest suites and Playwright browser tests |
| `scripts/` | Local start-up, AWS deploy, backups, DB-usage report, type generation, book checks |
| `infra/aws/` | CloudFormation/SAM template for the AWS stack |
| `ops/` | Self-hosting helpers: backup cron, off-site copies |
| `docs/` | Guides, AWS notes, verification evidence, user manual and handover documents |
| `shots/` | Reference screenshots used in design review |

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md). In short: branch from `main`, open a pull request, and merge only when CI is green.
Nobody pushes to `main` directly. Report security problems privately as described in [SECURITY.md](SECURITY.md).

## Documentation

- [Development guide](docs/development.md): setup, configuration, first company, tests
- [Features and accounting rules](docs/features.md)
- [AWS deployment](docs/aws.md)
- [Operations: backups and self-hosting](docs/operations.md)
- [Launch readiness](docs/launch-readiness.md): what's still needed before tax billing
- [Verification evidence](docs/verification.md)
- User guides (PDF): [user manual](docs/manual/Hisaab-user-manual.pdf), [user guide](docs/handover/user-guide.pdf), [admin runbook](docs/handover/admin-runbook.md)

## Licence

Hisaab is **source-available, not open source**. You may read the code here, but you may not use, run, copy,
modify or distribute it, for any purpose, paid or free, without written permission from the Tech Sangi team.
See [LICENSE](LICENSE) for the full terms.
The bundled Noto fonts are under the SIL Open Font License.
