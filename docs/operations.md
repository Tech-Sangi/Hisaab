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

