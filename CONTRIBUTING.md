# Contributing to Hisaab

Thanks for helping. Hisaab keeps people's books, so changes are reviewed carefully. This page explains how.

## Ground rules

- **Everything goes through a pull request.** Nobody pushes to `main`, admins included. A PR merges only when CI ("Verify Hisaab") is green.
- **Posted accounting records are never edited or deleted.** Fix mistakes with reversals. Don't weaken the database triggers that enforce this.
- **Every company's data stays separate.** Every query that reads or writes company data filters by `tenant_id`. Add a test that proves one company can't see another's data.
- **No secrets in the repository.** Use `.env` locally (Git ignores it) and SSM / GitHub secrets in hosted environments.
- **Don't enable tax billing.** `TAX_BILLING_ENABLED` must stay `false` until an IRD-verified implementation exists.

## Set up

Follow the [development guide](docs/development.md). The quickest route is `docker compose up -d --build --wait`.

## Make a change

1. Create a branch from the latest `main`: `git switch -c fix/short-description`.
2. Make the change, with tests:
   - API or accounting logic: a pytest test in `tests/`. Run it against PostgreSQL as well as SQLite when you touch queries or triggers (see the guide).
   - Interface: a Playwright test in `e2e/` for new flows. Check it at 360 px, 768 px and 1440 px wide.
   - Database: a new Alembic migration in `migrations/`. Never edit one that has already been merged.
   - API shape: run `npm run api:types` with the API running, and commit `openapi.json` and `web/generated/api.ts`.
3. Run the checks locally:
   ```sh
   python -m pytest -q
   npm run build
   npm test
   ```
4. Push and open a pull request. Fill in the template: what changed, why, and how you tested it.

## Style

- Python: follow the code around you, use type hints, and keep functions small. Money uses `Decimal`, never `float`.
- TypeScript: strict mode is on. Use the generated API types instead of hand-written ones.
- Interface work: read [CLAUDE.md](CLAUDE.md), the project's design rules, before designing screens.
- Write user-facing text in plain language, in both English and Nepali where the screen is translated.
- Commit messages say what changed and why, in the imperative ("Add supplier aging report").

## Dependencies

Dependabot opens update PRs weekly. Python packages are pinned in `requirements.lock.txt`. Update the lock file in the same PR as `pyproject.toml`.

## Questions

Open a GitHub issue, or ask the team in a pull request.
