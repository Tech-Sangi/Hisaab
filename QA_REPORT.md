# Hisaab QA audit report (round 6)

**Date:** 31 December 2026
**Code audited:** `main` at `a066699` (merge of PR #120).
**Scope:** everything merged since round 5 (`c60801a`), tested in depth where it is new:

- **PR #120:** the free trial from the site, sign-up confirmed by a 6-digit emailed code (migration 018), service charges typed on an invoice, kinds of a piece product, and draft editing fixes.
- **PR #119:** backdated stock drafts ("Post dated …").
- **Billing and super admin:** QR payment requests, approval, read-only companies, and the admin authenticator.
- **Others:** the AI assistant, Google sign-in, account deletion, demo requests and the landing site.

The core accounting from rounds 1–5 is covered by the existing suite, which was rerun this round, including the 58-entry invariant dataset. Earlier reports are in git history; round 5 is at `c60801a`.

**Environment:** local only.

- **Python tests:** throwaway SQLite files. PostgreSQL ran in a throwaway container made for this audit (`hisaab-qa-r6-pg`, `127.0.0.1:55438`), with a fresh database per test.
- **Browser tests:** the local dev servers (API 8008, web 5188), run against a fresh migrated database in that same container, with CI's settings (`DEMO_MODE=true`, sign-up off).
- **Not used:** any production database, keys or customer data. The local `hisaab` dev database was not used.

**App source changed during audit:** none. One test file was added (section 6) and this report was rewritten.

## 1. Executive summary

**Verdict: the books still balance and companies stay isolated, but there are two High bugs to fix before sign-up is turned on in production.**

- **BUG-026 (High):** someone else can set the password of the account you are signing up for.
- **BUG-027 (High):** a service charge can sell a real stocked product and book its cost.

**What held:**

- **Accounting invariants:** every invariant check passed on SQLite and PostgreSQL. That includes new checks for service charges, kinds, and a quotation turned into a sale and then fully returned.
- **Isolation and roles:** another company can't see, cancel or open the proof of my payment. Staff can't start a payment. A company Owner gets 404 from every super admin route. The client can't set the payment amount.
- **Sign-up:** an address that already has an account gets the same reply as a new one. A code works once, five wrong codes lock it, the email is case-insensitive, and the trial is 30 days.
- **Books after the browser suite:** `scripts/check_books.py` reports every journal balanced and stock reconciled after the browser tests' real postings.

**What broke:**

| Severity | Count | Bugs             |
| -------- | ----- | ---------------- |
| Critical | 0     |                  |
| High     | 2     | BUG-026, BUG-027 |
| Medium   | 2     | BUG-028, BUG-030 |
| Low      | 1     | BUG-029          |

**Baseline before this round:**

- **SQLite (full suite):** 574 passed, 17 skipped, 0 failed.
- **PostgreSQL:** 13 files, including every test that is PostgreSQL-only, ran on PostgreSQL. All 276 tests passed except the 6 new round-6 bug probes (BUG-026 to BUG-029). Nothing was skipped.
- **Browser suite (150 tests, 2 workers):** 125 passed, 14 failed, 8 skipped, 3 did not run. All 14 failures were load and setup, not the app:
  - The billing test needs `DATABASE_URL` in the runner's environment, as CI sets it.
  - The other 13 timed out on the loaded machine.
  - Rerun one at a time with `DATABASE_URL` set, all 17 tests in those failing files passed except 3 role walkthroughs, which visit every page twice within 30 s. With a 90 s limit all 6 roles tests passed.
- **App start:** the API started with no warnings except the expected `MAIL_BACKEND=console` line. `/api/v1/health` returned `{"status":"ok","database":"ready"}`, and every web route tried answered 200.

## 2. Feature inventory

| Feature                                 | Entry points                                                          | Key files                                          | Coverage before | Tier | Status this round                                                                                                         |
| --------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------- | --------------- | ---- | ------------------------------------------------------------------------------------------------------------------------- |
| Sign-in, sessions, roles                | `/auth/login`, `/users`, `/login`                                     | `routes/auth.py`, `session.py`                     | good            | P0   | **Pass** (suite rerun)                                                                                                    |
| Sign-up with an emailed code (PR #120)  | `POST /auth/register`, `/auth/register/confirm`, `/login?start=trial` | `routes/auth.py:54-121`, `shell/auth.tsx`          | good            | P0   | **Fail**: BUG-026, BUG-029, BUG-030                                                                                       |
| Documents and posting                   | `/documents/*`, `/new/:kind`                                          | `accounting/posting.py`, `transactions/Editor.tsx` | good            | P0   | **Pass** (suite rerun)                                                                                                    |
| Service charges on an invoice (PR #120) | sale lines with `charge_name`                                         | `accounting/posting.py:61-124`, `schemas.py:203`   | partial         | P0   | **Fail**: BUG-027, BUG-028                                                                                                |
| Kinds of a piece product (PR #120)      | sale lines with `pieces`                                              | `schemas.py:195-235`, `pdf.py:287`                 | partial         | P0   | **Pass**: quantity = sum of copies, totals to the paisa, PDF total matches, refused on sized products                     |
| Ledger, reports, VAT, locked periods    | `/reports/*`, `/periods`                                              | `accounting/*`, `reports.py`                       | good            | P0   | **Pass** (invariant tests rerun on SQLite and PostgreSQL)                                                                 |
| Backdated stock drafts (PR #119)        | `POST /documents/{id}/post`, "Post dated …"                           | `accounting/posting.py:190-200`                    | good            | P0   | **Pass** (`test_backdated_stock.py` on both databases)                                                                    |
| Billing, plans, read-only companies     | `/billing/*`, Settings › Plan                                         | `routes/billing.py`, `billing.py`, `deps.py:38`    | good            | P0   | **Pass**: owner-only, tenant-scoped, server-side price, read-only enforced (browser test "a paused company is read-only") |
| Super admin panel                       | `/admin/*`                                                            | `routes/platform.py`                               | good            | P0   | **Pass**: 404 for non-admins and phone tokens; approve and reject by keyboard (browser)                                   |
| AI assistant                            | `/assistant/*`                                                        | `routes/assistant.py`, `assistant/`                | good            | P1   | **Pass** (suite rerun). Each conversation is scoped to its user and company. Not tested with a real model provider        |
| Google sign-in                          | `/auth/google/*`                                                      | `routes/google.py`                                 | good            | P1   | **Pass** (suite). **Not tested** with real Google                                                                         |
| Account deletion                        | `POST /me/delete`                                                     | `routes/company.py:194`                            | good            | P1   | **Pass** (suite)                                                                                                          |
| Demo requests                           | `POST /demo-requests`, `/contact`                                     | `routes/enquiries.py`                              | good            | P1   | **Pass** (suite)                                                                                                          |
| Public site, trial buttons              | `/`, `/pricing`, `/features`, `/contact`                              | `web/site/*`                                       | good            | P2   | **Pass** (browser `public-site.spec.ts`)                                                                                  |
| Mobile app (Expo)                       | `mobile/`                                                             |                                                    | partial         | P1   | **Not tested** this round: needs an emulator                                                                              |
| Real email delivery, deploy migrations  |                                                                       |                                                    |                 | P1   | **Not tested**: need production or real keys                                                                              |

## 3. Accounting invariants

The round 1–5 invariant tests ran again on SQLite and on PostgreSQL. They post 58 entries across two warehouses from 1 October to today: partial payments, an over-payment, a voided journal, refunds, VAT and sized lines. New this round:

- a service-charge sale;
- a kinds sale at Rs 3.33 with a paisa discount;
- a quotation with kinds and a charge, turned into a sale and then fully returned.

| Invariant                                              | Result                                                                                         |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Every journal entry: debits = credits, to the paisa    | Pass, including the new cases. Also passed on the browser suite's postings (`check_books.py`)  |
| Trial balance balances                                 | Pass                                                                                           |
| Balance sheet: assets = liabilities + equity           | Pass                                                                                           |
| P&L net income = change in equity                      | Pass                                                                                           |
| Ledger balances = independent recomputation            | Pass                                                                                           |
| Invoice total = lines + VAT − discounts; no paisa lost | Pass: 3 × Rs 3.33 − Rs 0.01 = Rs 9.98 on the bill and the PDF                                  |
| Money stored as decimal, never float                   | Pass                                                                                           |
| Voids and returns keep history                         | Pass: a full return brings receivables back to zero                                            |
| Locked periods refuse entries                          | Pass (suite, and the assistant test fixed in PR #120)                                          |
| Reports repeatable; month ranges add up                | Pass                                                                                           |
| Multi-currency                                         | Not applicable (NPR only)                                                                      |
| Audit trail                                            | Pass                                                                                           |
| **Stock moves only for stocked products**              | **Fail: BUG-027.** A typed service charge took one unit and Rs 100 of cost from a real product |

## 4. Confirmed bugs

### BUG-026: Someone else signing up with your email can set your new account's password

- **Severity:** High (account takeover)
- **Feature / Tier:** sign-up with an emailed code / P0
- **Steps to reproduce:**
  1. Ram signs up with `ram@test.np` and his password. A code is emailed to him.
  2. Before Ram types it, someone else signs up with `ram@test.np`, their own password and another company name.
  3. Ram gets a second code email. The screen tells him "Only the newest code works", so he types the newest code.
  4. The other person signs in with `ram@test.np` and _their_ password.
- **Expected:** the new account opens only with Ram's password, or the second request doesn't replace Ram's pending sign-up.
- **Actual:** the other person signs in (`200`). The account and its company were made from their request: their password, and their company name.
- **Evidence:** `tests/test_qa_audit_round6.py::test_someone_else_signing_up_with_my_email_cannot_set_the_password` fails with "the other person's password opened Ram's new account" on SQLite and PostgreSQL.
- **Root cause:** `api/routes/auth.py:70` deletes any pending sign-up for the address and stores the newest request's company, name and password hash. `register_confirm` (`auth.py:114-117`) then builds the account from whatever is pending, whoever asked for it.
- **Suggested fix:** ask for the password _after_ the code (create the account on confirm with a password typed then). Or keep the first pending row and only re-send its code. Either way the person who can read the inbox chooses the password.

### BUG-027: A service charge sells a real product whose SKU is SERVICE-CHARGE, taking its stock and cost

- **Severity:** High (wrong stock and wrong profit)
- **Feature / Tier:** service charges / P0
- **Steps to reproduce:**
  1. Create a stocked product "Servicing kit" with SKU `SERVICE-CHARGE`. The app allows it.
  2. Put 10 in stock at Rs 100.
  3. Post a sale with a typed service charge "Design fee", Rs 750.
- **Expected:** the charge is income only. Stock stays at 10, and no cost is booked.
- **Actual:** stock drops to 9. The ledger books Rs 100 of cost of goods sold, and inventory falls by Rs 100. With no stock on hand, the charge can't be posted at all ("Insufficient stock").
- **Evidence:**
  - `test_service_charge_does_not_take_stock_from_a_real_product_with_its_sku` fails with "9.0000 left".
  - `test_service_charge_is_not_blocked_by_a_product_already_using_its_sku` fails with 409 "Insufficient stock".
  - Trial balance after step 3: 5000 Cost of goods sold Dr 100.00; 1200 Inventory 1000 → 900.
- **Root cause:** `charge_product` (`api/accounting/posting.py:104`) finds the built-in item by SKU alone. Product creation (`routes/inventory.py:36`) doesn't reserve that SKU, so a company's own product becomes the charge item.
- **Suggested fix:** mark the built-in item with a flag (e.g. `builtin="service_charge"`) and look it up by that. Refuse the SKU on user products, or never treat a user product as the charge item.

### BUG-028: The built-in Service charge item can be edited, which breaks charges

- **Severity:** Medium
- **Feature / Tier:** service charges / P0
- **Steps to reproduce:**
  1. Add a service charge to any sale, so the item "Service charge" exists.
  2. Path A: in Products, edit "Service charge" and tick "Track stock". Save works.
  3. Path A, continued: post a new sale with a service charge.
  4. Path B, instead of A: edit "Service charge" and change its SKU to `SVC`. Then edit an existing draft that has a service charge and save it.
- **Expected:** the built-in item can't become a stock item or lose its SKU, or charges keep working whatever its settings.
- **Actual:**
  - **Path A:** every service charge fails with 409 "Insufficient stock. Receive stock before posting this transaction."
  - **Path B:** the draft can't be saved: 422 "Service charge keeps its own name. Add a service charge as its own line." The next new charge silently makes a second "Service charge" item.
- **Evidence:** `test_service_charge_after_its_item_is_set_to_track_stock` and `test_draft_with_service_charge_still_saves_after_its_item_sku_changes`.
- **Root cause:** `update_product` (`api/routes/inventory.py:50-73`) treats the built-in item like any product. `posting.py:68` then rejects charge lines whose item no longer has the charge SKU.
- **Suggested fix:** the same flag as BUG-027. Lock `sku` and `track_stock` on the built-in item (name and category can stay editable), and recognise it by the flag at `posting.py:68`.

### BUG-030: Wrong sign-up codes sent at the same time aren't all counted

- **Severity:** Medium (weakens the five-try limit)
- **Feature / Tier:** sign-up with an emailed code / P0 (PostgreSQL only)
- **Steps to reproduce:**
  1. Start a sign-up.
  2. Send 12 wrong codes at once, one connection (under its 20-failure limit).
  3. Send the right code.
- **Expected:** after five wrong tries the code is dead, so the right code is refused.
- **Actual:** the right code creates the account (`201`). The parallel requests each read the try count before any of them saved it.
- **Evidence:** `test_parallel_wrong_codes_still_count_as_five_tries`, run with `HISAAB_TEST_DATABASE_URL`.
- **Root cause:** `api/routes/auth.py:94` reads the pending row without a lock; `:105` increments it. This is the race that `check_code` in `platform.py` already avoids with `with_for_update()`.
- **Suggested fix:** `select(m.PendingSignup).where(...).with_for_update()` in `register_confirm`, as the admin code check does.

### BUG-029: Three requests from anyone block sign-up for an email address for 15 minutes

- **Severity:** Low
- **Feature / Tier:** sign-up / P0
- **Steps to reproduce:**
  1. From one connection, send three sign-up requests with `blocked@test.np`.
  2. The real owner of that address signs up from another connection.
- **Expected:** the owner gets a code (the per-address limit slows code emails, without locking out the person).
- **Actual:** 429 "Too many attempts. Try again in 15 minutes." The block can be renewed every 15 minutes.
- **Evidence:** `test_someone_else_cannot_block_my_signup_by_using_my_email`.
- **Root cause:** the `register_account` limit (3 per address, `api/main.py:160`) counts every request for the address, from anyone (`auth.py:61-64`).
- **Suggested fix:** past the limit, reply 202 as usual but don't send another email. Or count per address _and_ connection, keeping a higher per-address ceiling.

## 5. Suspected issues and observations (not reproduced as bugs)

- **Trial restarts:** deleting the Owner account frees the email, and signing up again gives a new 30-day trial. This is the "one trial per business" item still waiting for a decision. It isn't a regression.
- **Unused sign-ups stay stored:** pending sign-ups that are never confirmed are never deleted, unless the same address signs up again. The table can grow slowly from bots, bounded by the IP limits. Not measured.
- **"Send a new code" and the bot check:** the web's "send a new code" (`shell/auth.tsx:197`) doesn't retry when the server asks for a fresh human check (428), as the first send does. It wasn't reproduced, because the bot check is off locally.
- **Slow browser walkthroughs:** the role walkthroughs (`e2e/roles.spec.ts`) need more than 30 s on a slower machine running the unbundled dev server. CI passes. Not an app bug.

## 6. Coverage gaps and new tests

**New file:** `tests/test_qa_audit_round6.py`, 26 tests.

- **Service charges (8):** balanced posting with the printed name, refused on purchases, returns refused for a charge not sold or for more than was sold, duplicate names, and the BUG-027 and BUG-028 cases.
- **Kinds (3):** quantity and total, a paisa discount with the PDF total, refused on sized products.
- **Sign-up (8):** same reply for used and new emails, code works once, five-try lock, case-insensitive email, trial options, 30-day trial, and the BUG-026, BUG-029 and BUG-030 cases.
- **Billing and admin (4):** staff can't pay, another company can't touch my payment, the client can't set the amount, an Owner isn't a super admin.
- **Round trip (1):** a quotation with kinds and a charge, turned into a sale and fully returned, nets to zero.

Each confirmed bug has a test marked `xfail(strict=True)`. It fails today, and fails the run once the bug is fixed, so the marker gets removed with the fix.

**Still not covered:**

- the mobile app;
- real Google sign-in and email delivery;
- the assistant with a real model;
- the Supabase-specific migration;
- load with 10k+ transactions (not run this round).

### Test runs

| Run                                                                         | Result                                                                                               |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Baseline, SQLite, full suite                                                | 574 passed, 17 skipped, 0 failed                                                                     |
| PostgreSQL: the PG-only, audit, sign-up, billing, kinds and backdated files | 276 passed, 6 failed (the new bug probes before their marks), 0 skipped                              |
| PostgreSQL race probe (BUG-030)                                             | failed as described                                                                                  |
| Browser suite, 2 workers                                                    | 125 passed, 14 failed (load and setup), 8 skipped, 3 did not run                                     |
| Browser failures rerun one at a time                                        | 14 passed, 3 timed out; with a 90 s limit all 6 roles tests passed                                   |
| Books after the browser suite (`check_books.py`)                            | journal balanced, inventory reconciled                                                               |
| **Final, SQLite, full suite with the new file**                             | **593 passed, 18 skipped, 6 xfailed, 0 failed** (the 18th skip is the PostgreSQL-only BUG-030 probe) |

## 7. Top 5 recommended fixes, in order

1. **BUG-026:** let only the inbox owner choose the password. Ask for it after the code, or keep the first pending sign-up. Do this before sign-up is turned on in production.
2. **BUG-027 and BUG-028 together:** recognise the built-in Service charge item by a flag, not its SKU. Lock its SKU and stock tracking.
3. **BUG-030:** lock the pending sign-up row while checking a code.
4. **BUG-029:** past the per-address limit, reply as normal without sending another email.
5. **One trial per business:** decide whether to require a phone number, or limit trials by PAN. This also closes the "delete and sign up again" trial restart.

## 8. Fixes made after the audit (branch `qa-round6-fixes`)

All five confirmed bugs are fixed. Each bug's test lost its `xfail` mark and now passes. Run against unfixed `main`, those tests fail.

- **BUG-026:** the confirm step now carries the sign-up details (business, name, password) with the code, from the screen that asked for it, and the account is made from those. A pending sign-up keeps only its code. The web and mobile apps send the details they already hold. A code sent without details is refused (`422`).
- **BUG-027 and BUG-028:** the Service charge item is marked `builtin = "service_charge"` and found by that mark, never by SKU. If the company already has its own `SERVICE-CHARGE` product, the built-in item gets the next free SKU. The built-in item refuses Track stock (`422`), and changing its SKU no longer breaks drafts.
- **BUG-030:** the pending sign-up row is locked (`SELECT … FOR UPDATE`) while a code is checked, so parallel wrong codes each count.
- **BUG-029:** the 3-per-15-minutes limit now counts per address and connection, so other people's requests no longer lock you out. A per-address cap of 10 (any connection) still stops an inbox being flooded.

**Migration 019:**

- adds `products.builtin` and marks the Service charge items that already exist;
- leaves a company's own `SERVICE-CHARGE` products alone;
- makes the old `pending_signups` detail columns optional, so a server still running the older code during a deploy keeps working.

It was tested on PostgreSQL with data in the old 018 shape, upgrading, downgrading and upgrading again.
