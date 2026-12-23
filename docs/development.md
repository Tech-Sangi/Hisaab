# Development guide

How to run, configure and test Hisaab on your own machine. Start with the [README](../README.md) quick start.

## Quick start with Docker

Requires Git and Docker Desktop (or Docker Engine with the Compose v2 plugin). Start Docker before running these commands. Python and Node are needed only for native development and the host-side verification/backup scripts.

```sh
git clone https://github.com/Tech-Sangi/Hisaab.git
cd Hisaab
```

Copy the example environment file:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```sh
# macOS / Linux
cp .env.example .env
```

Build and start the application:

```sh
docker compose up -d --build --wait
```

Open **http://127.0.0.1:8008**. API documentation is at **http://127.0.0.1:8008/docs**. Database migrations and sample-data setup run automatically. The worker processes queued PDFs, imports, and insight jobs. All three containers restart automatically after a crash or a reboot of Docker/the host (`restart: unless-stopped`), and their logs rotate at 5 × 10 MB per service.

The sample owner login is **`owner@hisaab.demo` / `Hisaab-demo-2026!`**. `.env.example` enables this demo and HTTP cookies for local use. Self-service registration is off by default; set `REGISTRATION_ENABLED=true` to let visitors create an empty, isolated company from the sign-in page. Every dashboard figure is derived from posted transactions. For real deployments, use a clean database and `DEMO_MODE=false`; changing the flag does not delete an existing demo account.

Database files persist in the `hisaab_data` Docker volume. Stop all services while keeping the data with `docker compose stop`; a stopped service stays stopped until you start it again. Inspect startup problems with `docker compose logs --tail=100 api worker database`; ports **8008** and **55438** must be available on the host.


## Native development on Windows

Requires Python 3.11+, Node 22+, and Docker Desktop. Clone the repository as above, then run from its root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/start.ps1
```

The script installs locked dependencies, builds the interface, starts the dedicated PostgreSQL container on **55438**, migrates the database, and serves the application at **http://127.0.0.1:8008**. It uses one API worker. Existing installations can use `scripts/start.ps1 -NoInstall` after building updated source.

For frontend development, after the initial setup, start the API in one terminal:

```powershell
.venv/Scripts/python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8008 --reload --reload-dir api
```

Start Vite in a second terminal:

```powershell
npm run dev
```

Open **http://127.0.0.1:5188**. API documentation: **http://127.0.0.1:8008/docs**.

If the Docker API is already running, stop it before starting a development API on the same port: `docker compose stop api worker`. To stop the complete local deployment while keeping its database volume, run `docker compose stop`.

For native development on macOS/Linux, use `python3 -m venv .venv`, activate it with `source .venv/bin/activate`, then run `pip install -r requirements.lock.txt`, `npm ci`, `npm run build`, `docker compose up -d --wait database`, and `python -m alembic upgrade head`. Start `python -m uvicorn api.main:app --host 127.0.0.1 --port 8008 --reload --reload-dir api` and `npm run dev` in separate terminals. Copy `.env.example` to `.env` first. Run `python -m api.worker` in a third terminal when testing queued jobs.


## Configuration

Keep local settings and secrets in `.env`, which Git ignores. Use server-side secrets in a hosted deployment.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Native API database connection; defaults to the local database on port 55438. Compose supplies its own internal database address. |
| `POSTGRES_PASSWORD` | Compose database password; the example value is for local development. If changed, also update the password in `DATABASE_URL` for native tools. Changing it does not reset a password in an existing database volume. |
| `DEMO_MODE` | `true` creates the labeled sample company and shows its login on the sign-in page; use `false` with a clean database for real businesses. |
| `REGISTRATION_ENABLED` | `false` (default) hides sign-up and rejects `/auth/register`; create companies with `python -m api.admin create-company`. `true` allows self-service sign-up. |
| `COOKIE_SECURE` | `false` for local HTTP; `true` behind HTTPS. |
| `ENCRYPTION_KEY` | Fernet key required by backup creation and restoration; see the backup instructions below. |
| `STATEMENT_TIMEOUT_SECONDS` | Longest a single database query may run, default `25`, under Vercel's 30-second request limit. A query that runs longer is stopped, nothing is saved, and the user is told to try again. `0` turns the limit off. |
| `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` | Optional HTTPS OpenAI-compatible provider URL, server-side credential, and model identifier. Leave blank to use deterministic insights. |
| `AI_DAILY_LIMIT` | Maximum AI requests per tenant per day; defaults to 25. |
| `AI_AGENT_ENABLED` | `true` makes the bookkeeping assistant available. It also needs the provider above, and an Owner must turn it on for the company in **Settings → Assistant**. The assistant only drafts entries; a person approves each one before anything is recorded. Defaults to `false`. |
| `AI_MODEL_SMALL` | Optional cheaper model for assistant turns. After two failed tool calls in a turn it hands over to `AI_MODEL`. The model must support OpenAI-style tool calling. |
| `AI_AGENT_DAILY_TURNS`, `AI_AGENT_USER_PER_MINUTE` | Assistant messages allowed per company per day (default 200) and per person per minute (default 10). |
| `AI_MONTHLY_TOKEN_BUDGET` | Tokens per company per month before the assistant pauses; defaults to 2,000,000. An Owner can set a company-specific budget in Settings. |
| `AI_PRICE_INPUT`, `AI_PRICE_CACHED`, `AI_PRICE_OUTPUT` | USD per million input, cached-input and output tokens, copied from the provider's price page. Used only for the cost estimate in **Settings → Assistant**; 0 shows tokens without a cost. |
| `APP_URL` | The address people open in their browser, for example `https://books.example.com`. Password reset links point here. |
| `MAIL_BACKEND` | `console` (default) writes reset emails to the API log instead of sending them; use it only for development. `resend` sends them through Resend. `smtp` sends through any other provider's SMTP relay (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, STARTTLS on 587). The API refuses to start if the chosen backend is missing its settings. |
| `RESEND_API_KEY` | Resend API key, created with **Sending access** only (it starts with `re_`). Keep it in `.env` or your host's secret store, never in frontend code. |
| `MAIL_FROM` | Sender, for example `Hisaab <no-reply@mail.example.com>`. The domain must be verified in Resend: add the DNS records Resend shows (SPF and DKIM), plus a DMARC record, so reset emails reach inboxes rather than spam. |
| `PASSWORD_RESET_MINUTES` | How long a reset link works; defaults to 30. |
| `FORWARDED_ALLOW_IPS` | Addresses allowed to set `X-Forwarded-For` and `X-Forwarded-Proto`. Compose trusts private ranges, which is safe because the API port is published on loopback only: requests arrive from the host's reverse proxy through Docker's gateway. The API then sees each visitor's real address (sign-in limits) and `https` (same-origin check, HSTS). If you publish the port more widely, set this to the proxy's exact address. |
| `TAX_BILLING_ENABLED` | Must remain `false`; live tax billing is not implemented. Compose enforces `false`. |

After changing Docker environment settings, rerun `docker compose up -d` so the containers are recreated with the new configuration. Never put AI keys in `VITE_*` variables or frontend code.


## Creating the first company

With registration disabled, create each client company and its Owner on the server. The command prompts for the password without echoing it (or reads `HISAAB_OWNER_PASSWORD`):

```sh
# Docker deployment
docker compose exec api python -m api.admin create-company --company "Client Traders" --name "Owner Name" --email owner@example.com

# Native installation
.venv/Scripts/python.exe -m api.admin create-company --company "Client Traders" --name "Owner Name" --email owner@example.com
```

The Owner then signs in and adds staff accounts from Settings.


## Verification

```powershell
# Fast SQLite acceptance suite (PostgreSQL-specific cases skip explicitly)
.venv/Scripts/python.exe -m pytest -q

# Full PostgreSQL suite: creates and removes disposable hisaab_test_* databases
$env:HISAAB_TEST_DATABASE_URL = $env:DATABASE_URL
# If DATABASE_URL is in .env rather than shell environment, use the local URL:
$env:HISAAB_TEST_DATABASE_URL = 'postgresql+psycopg://hisaab:hisaab-local-only@127.0.0.1:55438/hisaab'
.venv/Scripts/python.exe -m pytest -q

npm run build
npx playwright install chromium
npm test
.venv/Scripts/python.exe scripts/check_books.py
```

The PostgreSQL test account needs database-creation privileges because each test receives an isolated disposable database. CI runs against PostgreSQL and checks generated API types. API contract regeneration: `npm run api:types` with the API running. `web/generated/api.ts` and `openapi.json` are generated artifacts.

Browser tests cover contact creation, invoice draft recovery and posting, English/Nepali mobile navigation, report and insight evidence links, offline behavior, and desktop/mobile screenshots. PDF QA: `python scripts/render_sample_pdf.py`, then render `artifacts/pdf/bilingual-invoice.pdf` with Poppler. The Noto fonts are distributed under the included OFL license.

To run the same browser suite against the built Docker application, set `$env:HISAAB_WEB_URL='http://127.0.0.1:8008'` before `npm test`. Latest observed results are recorded in [verification](verification.md).

## Assistant eval

`tests/eval/assistant_cases.jsonl` holds 60 requests in English, Nepali and Romanized Nepali with the proposal each should produce (or none, for unclear and out-of-scope requests). `python scripts/assistant_eval.py --offline` checks the runner without calling a model. `python scripts/assistant_eval.py --yes` sends every case to the configured provider, so it costs money; it reports correct proposals (target 90%), records written without approval (must be 0), p95 latency (target under 10 s), tokens and estimated cost. Run it on staging before turning the assistant on for a company, and after changing `AI_MODEL`.
