# Operations: backups and self-hosting

Backups, restore drills and running Hisaab on your own server. For AWS, see [aws.md](aws.md).

## Backups and deployment

Generate a backup encryption key and store it in a secret manager or the ignored local `.env`:

```powershell
.venv/Scripts/python.exe -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
.venv/Scripts/python.exe scripts/backup.py create
.venv/Scripts/python.exe scripts/backup.py verify-restore backups/<backup>.enc --database hisaab_restore_<unique_suffix>
```

Backups use a consistent exported PostgreSQL snapshot and Fernet authenticated encryption. Restore drills require a new `hisaab_restore_*` database and compare checksums, record counts, journal balances, and inventory reconciliation. They never overwrite the application database. Keep the encryption key separately from the backup. The backup helper targets the local Compose database by default. With `BACKUP_PG_TOOLS=local` it runs `pg_dump` and `pg_restore` from `PATH` against `DATABASE_URL` and dumps only the `public` schema, which is how `.github/workflows/backup.yml` backs up the hosted database every hour, stores it in S3 under Object Lock, and restores each backup into a throwaway server to check it (see "Backups" in `docs/aws.md`). That workflow's header lists the two repository secrets it needs. Backups currently encrypt in memory, so very large databases need a streaming backup service.

`scripts/backup-daily.ps1` is suitable for a daily Windows Task Scheduler job. No operating-system task or future schedule is installed automatically. Configure off-device encrypted storage, retention, alerts, and regular restore drills before real data is stored.

`docker compose up --build api` builds the complete application. The API and database bind to loopback. `Caddyfile.example` provides the HTTPS reverse-proxy configuration: replace the example domain and set `COOKIE_SECURE=true`, `DEMO_MODE=false`, a strong database password, and a separate encryption key. Caddy replaces any `X-Forwarded-For` a visitor sends with the visitor's real address, and the API trusts it only from the private Docker gateway (`FORWARDED_ALLOW_IPS`). Use a non-superuser database runtime role and a separate migration role; the included local Compose account is for development. Sign-in limits count failures only: 30 per visitor address and 10 per account in 15 minutes, and a successful sign-in clears that account's count. One API worker is intentional because these limits are process-local; a scaled deployment needs a shared gateway limiter. Pin infrastructure images to reviewed digests when deploying.

Operational probes: `/api/v1/health` for readiness, `scripts/check_books.py` for per-company reconciliation, structured API failure logs, and `/api/v1/jobs/{id}` for job failures. Credentials and request bodies are excluded from application failure logs. Store AI credentials only in server-side environment secrets. No public deployment or production account changes are made by local setup.


## The super admin team

The first super admin is made on the server: `python -m api.admin grant-superadmin --email ...` (the person
signs up first). Their authenticator is optional, but they must set one up (Admin panel, Your sign-in)
before they can change the team.

From then on, the panel's **Admin team** tab does the rest, each step needing a fresh authenticator or
recovery code and a reason, and each recorded in the audit trail (`team.*`):

- **Invite an admin.** The person gets a one-time link (`/admin-invite`, 72 hours). They set up an
  authenticator and enter a code from it. Someone with a Hisaab account must accept from a browser signed
  in to that account through the normal sign-in (password with its bot check and lockouts, or Google); the
  link never checks a password itself. Someone new chooses a password, behind the same bot check as
  signing up, and gets their own empty workspace. The grant exists only after that, and requires the
  authenticator from then on; they can't turn it off.
- **Reset authenticator** for a lost phone: their codes stop working and the panel stays closed to them
  until they set up a new one.
- **Remove** takes panel access away at once. Their own Hisaab sign-in is untouched.

The server needs `BILLING_SECRET_KEY` (it encrypts authenticator keys) and working email for invitations.
Migration 020 adds the invitation table; run `alembic upgrade head` before deploying.
