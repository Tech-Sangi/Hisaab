# Security policy

Hisaab stores businesses' financial records and customer details, so we treat security reports as urgent.

## Reporting a problem

**Don't open a public issue.** Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository.
Include what you found, how to reproduce it, and what an attacker could do with it.

We aim to reply within 3 working days and to fix confirmed problems as quickly as their severity requires.

## In scope

- The API (`api/`), the web interface (`web/`), the AWS template (`infra/aws/`) and the deploy and backup scripts.
- In particular: one company seeing another's data, bypassing roles, altering posted records, leaked secrets.

## Please don't

- Test against the live pilot site or real customer data. Use a local copy (`docker compose up`) or ask for staging access.
- Run denial-of-service tests or automated scanners against hosted environments.

## Already in place

Hashed passwords, HttpOnly secure session cookies, server-enforced roles, per-company data isolation, rate-limited sign-in,
CSP/HSTS/frame-blocking headers, append-only ledger triggers, encrypted secrets (SSM), encrypted nightly backups,
and Dependabot updates with a dependency audit in CI.
