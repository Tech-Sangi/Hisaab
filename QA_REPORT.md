# Hisaab QA audit report (round 5)

**Date:** 14 December 2026
**Code audited:** `main` at `c60801a` (merge of PR #41).
**Scope:** what changed since round 4:
- **PR #41:** Add line under the last line, contact editing, draft PDFs, several sizes per line, 20-row pages, and the reminders bell.
- **PR #39:** reversing money moves and stock transfers, and refusing negative cash in hand.
- **Migration 013:** the Supabase lockdown.

The core accounting was tested in depth in rounds 1–3. Those tests run in the full suite and were rerun this round. Earlier reports are in git history: round 4 at `737b335`.

**Environment:** local only.
- **Python tests:** throwaway SQLite files, and fresh PostgreSQL databases on the local Docker server (`127.0.0.1:55438`).
- **Browser tests and probes:** the local dev servers (API 8008, web 5188) and the demo company.
- **Not used:** any production database, keys or customer data.

**App source changed during audit:** none. Only test files were added (section 6).

## 1. Executive summary

**Verdict: the books stay correct with the new features in play, but six bugs need fixing.** No Critical or High bugs.

**Update:** all six bugs (BUG-020 to BUG-025) are fixed on branch `fix-qa-round5`; each bug's **Status** line says how. Their tests no longer carry an expected-failure mark.

**What held:**
- **Books balance:** debits equal credits per journal and per warehouse after a VAT sale with sized lines, a partial return of a sized line, and a reversed receipt. The invoice adds up to the paisa.
- **Isolation and roles:** other companies can't edit my contacts, print my drafts or see my reminders. Viewers and warehouse staff can't edit contacts, and Sales staff can't edit suppliers.
- **Reversals:** a receipt reversal puts the cash back in the same warehouse. Two people reversing the same money move at once undo it once (PostgreSQL). A reversal can't be undone again by reversing the reversal.
- **Accessibility:** an axe scan of the reminders panel, pager, size rows and contact edit dialog found no WCAG A or AA violations at 1440 and 360 px.

**What broke:**
- **Medium:** an oversized size order is saved as a draft and then fails with a server error when posted (BUG-020).
- **Medium:** renaming a customer to "Walk-in customer" quietly moves all future counter sales onto that customer's account (BUG-021).
- **Low:** two reminders send people to pages they can't open or that don't list the item (BUG-022, BUG-023).
- **Low:** the per-size rows on a PDF don't always add up to the line above them (BUG-024, BUG-025).

| Severity | Count | Bugs |
|---|---|---|
| Critical | 0 | |
| High | 0 | |
| Medium | 2 | BUG-020, BUG-021 |
| Low | 4 | BUG-022, BUG-023, BUG-024, BUG-025 |

**Baseline before this round:** SQLite 379 passed, 14 skipped. The same counts as the full runs just before the merge, where PostgreSQL was 392 passed, 1 skipped, and the browser suite 70 passed, 4 failed, 5 skipped. The four browser failures were load and demo-data failures, explained in the PR #41 description. The app booted with no startup warnings: API `/api/v1/health` returned `{"status":"ok","database":"ready"}`, and the web server answered 200.

## 2. Feature inventory

| Feature | Entry points | Key files | Coverage before | Tier | Status this round |
|---|---|---|---|---|---|
| Sign-in, sessions, roles | `/auth/*`, `/users` | `main.py`, `auth.py` | good | P0 | **Pass** (suite rerun; not changed) |
| Documents and posting | `/documents/*`, `/new/:kind` | `accounting.py`, `transactions.tsx` | good | P0 | **Pass** (suite rerun) |
| Ledger, reports, VAT, locked periods | `/reports/*`, `/periods` | `accounting.py`, `reports.py`, `vat.py` | good | P0 | **Pass** (invariant tests rerun, plus a new one with sized lines) |
| Reversals of receipts, payments, money moves, transfers (PR #39) | `POST /documents/{id}/reverse` | `main.py:699`, `accounting.py` | good (`test_reversals.py`) | P0 | **Pass**: same-warehouse cash, double-undo refused, PostgreSQL race gives 200/409 |
| Tenant isolation for the new endpoints | `PUT /contacts/{id}`, `/notifications`, draft `/pdf` | `main.py`, `notifications.py` | partial | P0 | **Pass** |
| Several sizes per line | sale and quotation lines | `schemas.py:149`, `sizes.py`, `pdf.py:148` | good | P0 | **Fail**: BUG-020, BUG-024, BUG-025 |
| Draft PDFs | `GET /documents/{id}/pdf` on a draft | `accounting.py:178`, `pdf.py` | good | P1 | **Pass**: packs, VAT-inclusive sizes and receipts all match the posted bill |
| Contact editing | `PUT /contacts/{id}`, Edit details | `main.py:492`, `contacts.tsx` | good | P1 | **Fail**: BUG-021 |
| Reminders bell | `GET /notifications`, bell | `notifications.py`, `bell.tsx` | good | P1 | **Partial**: data and role scoping right; links wrong in BUG-022, BUG-023 |
| 20-row pages, panel spacing | 11 tables | `components.tsx` (`Paged`), `style.css` | good | P2 | **Pass**: keyboard, disabled ends, axe clean |
| Add line under the last line | sale, purchase, quotation forms | `transactions.tsx` | good | P2 | **Pass** (browser suite) |
| Supabase lockdown (migration 013) | migration | `013_lock_down_data_api.py` | reviewed | P1 | **Pass** on local PostgreSQL (no-op there). **Not tested** on Supabase: needs the production project |
| Deploy-time migrations, AI insights with a real provider | | | | P1/P2 | **Not tested**: need production or real keys |

## 3. Accounting invariants

The round 1–3 invariant tests (`tests/test_qa_audit.py`, `tests/test_qa_audit_warehouses.py`) ran again in the full suite. They post 58 entries across two warehouses from 1 October to today. A new test adds the new features to the mix: `test_books_balance_per_journal_and_per_warehouse_after_sized_sales_returns_and_reversals`. It posts a VAT sale with a sized line at Rs 12.35 per sq ft and paisa discounts, returns 3.33 sq ft of it, and reverses a receipt.

| Invariant | Result |
|---|---|
| Every journal entry: debits = credits, to the paisa (company and per warehouse) | Pass, including the new test |
| Trial balance balances | Pass |
| Balance sheet: assets = liabilities + equity (company and per warehouse) | Pass |
| P&L net income = change in equity for the period | Pass |
| Ledger balances = independent recomputation from the lines | Pass |
| Invoice totals = lines + VAT − discounts; no paisa lost | **Pass in the books**. The printed per-size rows can differ from the line by a paisa, or by the VAT (BUG-024, BUG-025). The ledger is right; the PDF's breakdown isn't |
| Money stored as decimal, never float | Pass |
| Reversal creates a reversing entry; history kept | Pass, now also for money moves and transfers |
| Locked periods refuse new entries | Pass (reversals are dated today) |
| Reports repeatable; Oct + Nov = Oct–Nov | Pass |
| Multi-currency | Not applicable (NPR only) |
| Audit trail for financial changes | Pass. Contact edits record the changed fields |

## 4. Confirmed bugs

### BUG-020: An oversized size order is saved as a draft, then posting it fails with a server error

- **Status:** **Fixed (branch `fix-qa-round5`).** Saving refuses sizes that add up to more than one line can hold, with "These sizes come to … square units, more than one line can hold (999,999,999). Check the width, height and copies." A draft saved before the fix now gets a 422 when posted ("This draft can't be posted as it is: the quantity on line 1 is too large to record. Open it, correct it and save it again."), never a 500. Tests: `test_an_impossibly_large_size_order_is_refused_with_a_clear_message` and `test_posting_an_oversized_draft_saved_before_the_fix_explains_instead_of_crashing`.
- **Severity:** Medium. Nothing wrong reaches the books, but the person gets "Internal Server Error" and a draft that can never be posted. A typo is enough: 100,000 × 10,000 ft is already past the limit.
- **Feature / Tier:** several sizes per line, P0.
- **Steps to reproduce:**
  1. Sign in as the demo owner.
  2. Start a quotation for a product priced by area (Flex).
  3. Enter one size: width 100000, height 100000, ft, 100000 copies.
  4. Save the draft. It saves, with quantity `1000000000000000.00`.
  5. Post it.
- **Expected:** saving is refused with a message such as "This order is too large. Check the sizes."
- **Actual:** saving returns 201. Posting returns **HTTP 500** "Internal Server Error". Tried against the local API with a quotation in the demo company. That draft is still there, with the note "QA round 5 probe - oversized sizes".
- **Evidence:** `tests/test_qa_audit_round5.py::test_an_impossibly_large_size_order_is_refused_with_a_clear_message` (xfail, strict). A probe run of the post step raised `pydantic_core.ValidationError: 1 validation error for DocumentIn` at `api/accounting.py:472`.
- **Root cause:** `Item.from_sizes` (`api/schemas.py:149`) runs after field validation and sets `self.quantity` to the summed area at line 166. That bypasses the `Quantity` limit of 999,999,999, so the draft is stored. Posting re-parses the payload with `DocumentIn.model_validate` (`api/accounting.py:472`). The quantity now fails validation, and nothing turns that error into a 422.
- **Suggested fix:** in `from_sizes`, refuse a total area above the `Quantity` maximum, with a plain message. Separately, catch `ValidationError` at `accounting.py:472` and return 422, so other stored drafts can't cause a 500 either.

### BUG-021: Renaming a customer to "Walk-in customer" moves every later counter sale onto that customer

- **Status:** **Fixed (branch `fix-qa-round5`).** "Walk-in customer" is refused as the name of any other contact, in create and edit, whatever the capitals or spacing. Companies that already have a renamed duplicate keep their counter sales on the real walk-in: when two match, the one never renamed and created first wins. Tests: the walk-in tests in `tests/test_qa_audit_round5.py`.
- **Severity:** Medium. Money is booked to the wrong customer's account, with no warning.
- **Feature / Tier:** contact editing, P1. Creating a new contact with that name does the same and predates PR #41.
- **Steps to reproduce:**
  1. Make one counter sale, so the shared Walk-in customer exists.
  2. Open an ordinary customer (Pokhara Stores), choose Edit details and rename it "Walk-in customer". Save.
  3. Make another counter sale, or call `POST /api/v1/contacts/walk-in`.
- **Expected:** the rename (and a new contact with that name) is refused, because the name is reserved for counter sales.
- **Actual:**
  - The rename returns 200, and the contact list has two "Walk-in customer" entries.
  - `POST /contacts/walk-in` then returns the renamed customer's id, not the real walk-in's, on both SQLite and PostgreSQL. Every later counter sale goes onto Pokhara Stores' account and its old balance.
- **Evidence:** `test_a_contact_cannot_be_renamed_into_a_second_walk_in_customer` and `test_a_new_contact_cannot_be_named_walk_in_customer_either` (xfail, strict). A probe printed `REAL a9f88998 RENAMED c74d6ee9 WALKIN RETURNS c74d6ee9`.
- **Root cause:** `update_contact` (`api/main.py:492`) only protects the existing walk-in's own name, and `add_contact` has no check at all. `walk_in_contact` (`api/main.py:515`) picks the first contact with that name using `db.scalar(...)`, with no order.
- **Suggested fix:** refuse "Walk-in customer" as the name of any other contact, in both create and edit, ignoring case and spacing. Better still, mark the walk-in contact with a flag and look it up by the flag, not by its name.

### BUG-022: Sales staff's overdue-money reminder sends them back to the Sales list

- **Status:** **Fixed (branch `fix-qa-round5`).** Staff who can't see costs (Sales, Warehouse) are sent to Contacts, which lists balances; Owner and Accountant still go to the Receivables tab.
- **Severity:** Low. The reminder is right, but the link goes nowhere useful.
- **Feature / Tier:** reminders bell, P1.
- **Steps to reproduce:**
  1. As the demo owner, add a Sales team member.
  2. Sign in as that member.
  3. Open the bell and click "Rs 172,625 overdue from 6 customers".
- **Expected:** a page listing the overdue invoices that the member can open, such as the receivables aging or the Contacts list.
- **Actual:** the link is `/reports?tab=receivables`. Sales staff can't open Reports (`web/main.tsx:257`), so they're redirected to `/sales`.
- **Evidence:**
  - Browser probe: `link text: Rs 172,625 overdue from 6 customers href: /reports?tab=receivables`, then `landed on: http://127.0.0.1:5188/sales`.
  - Test: `test_sales_staffs_overdue_reminder_opens_a_page_they_can_see` (xfail, strict).
  - The probe left a user "QA5 Sales probe" in the local demo company.
- **Root cause:** `api/notifications.py:40` uses one link for every role. The aging API itself allows Sales (`main.py:838`), but the page doesn't.
- **Suggested fix:** send Sales staff to `/contacts`, sorted by balance, or let them open the Receivables aging tab only.

### BUG-023: The drafts reminder links to the Sales list even when the drafts are stock moves, expenses or journals

- **Status:** **Fixed (branch `fix-qa-round5`).** Drafts that are all sales kinds open `/sales?status=draft`, all purchase kinds open `/purchases?status=draft`, and anything else (stock moves, expenses, journals, or a mix) opens the oldest draft itself. The Sales and Purchases lists now honour `?status=draft`, with a note "Showing drafts only" and a Show all transactions button. Browser test: `BUG-022: the drafts reminder opens the Sales list showing drafts only…`.
- **Severity:** Low.
- **Feature / Tier:** reminders bell, P1.
- **Steps to reproduce:**
  1. Sign in as Warehouse staff and save a stock transfer as a draft. Or, as the owner, save an expense as a draft.
  2. Open the bell and click "1 draft not posted yet".
- **Expected:** the list where that draft appears.
- **Actual:**
  - The link is `/sales`.
  - Warehouse staff can't open Sales, so they're redirected.
  - For the owner, the Sales list never shows expenses, journals or transfers, so the draft isn't there.
  - The Sales list also has no "drafts only" filter, so with many records (534 in the demo) even sales drafts are hard to find.
- **Evidence:** `test_warehouse_staffs_draft_reminder_opens_a_page_that_lists_their_drafts` and `test_owners_expense_drafts_reminder_leads_to_a_list_that_shows_them` (xfail, strict).
- **Root cause:** `api/notifications.py:72` picks `/purchases` only when every draft is a purchase kind, and `/sales` otherwise.
- **Suggested fix:** link by the kind of the oldest draft (stock kinds to `/inventory`, expenses and journals to `/accounting`, sales to `/sales`), and add a status filter (`?status=draft`) to those lists.

### BUG-024: On the PDF, the per-size rows can miss the line amount by a paisa

- **Status:** **Fixed (branch `fix-qa-round5`).** The size rows are now shares of the line amount, with the rounding remainder on the largest row, the same rule VAT uses. They always add up to the line exactly.
- **Severity:** Low. The bill total is right; only the breakdown printed under the line is off.
- **Feature / Tier:** several sizes per line, PDF, P0.
- **Steps to reproduce:** post a sale of a Rs 12.35 per sq ft product with three sizes of 13 × 26 in (2.35 sq ft each), then download the PDF.
- **Expected:** the three size rows add up to the line amount, 87.07.
- **Actual:** each row shows 29.02 (2.35 × 12.35 = 29.0225), so the rows add to 87.06 under a line of 87.07.
- **Evidence:** `test_size_rows_on_the_pdf_add_up_to_the_line` (xfail, strict). The PDF text contains "29.02" three times, and the bill total is "87.07".
- **Root cause:** `api/pdf.py:152` rounds each row on its own, while the line amount rounds the summed area times the rate.
- **Suggested fix:** put the rounding remainder on the largest row, as `vat._share` already does for VAT.

### BUG-025: On a VAT bill, the per-size rows are before VAT but the line amount includes VAT

- **Status:** **Fixed (branch `fix-qa-round5`).** Line amounts on the PDF are now before VAT when VAT is added on top, so lines and their size rows add up to the Subtotal and the VAT line carries the tax. When prices include VAT, the line shows the amount as typed. This changes the printed line amounts on every VAT-exclusive bill, not only sized ones.
- **Severity:** Low. PR #41 listed this as a decision to check; seen on a real bill, it reads as a mistake.
- **Feature / Tier:** several sizes per line, PDF, P0.
- **Steps to reproduce:** in a VAT-registered company, post a sale with 13% VAT and two sizes (4 × 4 ft × 2, and 8 × 3 ft), then download the PDF.
- **Expected:** the rows under a line add up to the amount on that line.
- **Actual:** the rows show 1,920.00 and 1,440.00 (3,360.00 together) under a line amount of 3,796.80.
- **Evidence:** `test_size_rows_and_the_line_amount_agree_on_a_vat_bill` (xfail, strict).
- **Root cause:** the line's Amount column is `net + tax` (`accounting.py:210`), while the size rows are `area × rate − discount` (`pdf.py:152`).
- **Suggested fix:** decide which the bill should show. Either show the line amount before VAT on bills with sized lines and let the VAT line carry the tax, or label the rows "before VAT".

## 5. Suspected issues and observations (not bugs, or not reproduced)

- **Overview donut contrast (suspected false positive):** axe reports 2.83:1 for the donut's centre label on the Overview page, against green `#8ccf2f`. The screenshot shows the label on a white inner circle, so axe is probably measuring the ring behind it. It shows with the reminders panel open or closed, so it isn't from PR #41.
- **The pager stays on its page when a filter changes but the number of rows doesn't.** Seen in the code (`Paged` resets on `rows.length`), not reproduced in the browser. Rare, and the rows shown are still correct.
- **Resolved since round 4:** stock transfers and money moves can now be reversed, and cash in hand can't go below zero (PR #39). The round 5 tests confirm both.
- **Still open from round 4:**
  - a category's spelling can't be changed while two or more products use it;
  - `workflows.spec.ts:282` adds "quintal" to the demo company on every run.
- **Local demo data has worn down** from repeated browser runs, causing known failures that aren't app bugs:
  - Pokhara cash is at Rs 0, so the Pokhara-to-Kathmandu money move test fails;
  - 219 drafts and 534 sales documents have built up, and the Insights page takes 3–6.5 s to load.

  Reseeding the local demo company would clear these.

## 6. Coverage gaps and new tests

New files:
- **`tests/test_qa_audit_round5.py`, 28 tests; 8 reproduce bugs and are marked `xfail(strict=True)`:**
  - **Sizes:**
    - an oversized order;
    - PDF rows against the line, without and with VAT;
    - the draft PDF of a VAT-inclusive sized line matches the posted bill;
    - sizes refused on a return;
    - part of a sized line returned.
  - **Contacts:**
    - another company can't edit my contacts;
    - extra fields are refused;
    - Viewer and Warehouse get 403;
    - Sales limits;
    - a second Walk-in customer, by edit and by create;
    - the audit entry lists the changed fields.
  - **Draft PDFs:** another company can't print my draft; a draft in packs matches the posted bill.
  - **Reminders:**
    - another company's records never show;
    - warehouse staff see only their own warehouse's low stock;
    - Viewers see no drafts;
    - signed-out users get 401;
    - where the links lead for Sales, Warehouse and expense drafts.
  - **Reversals:**
    - cash goes back to the same warehouse;
    - a double undo is refused;
    - reversals are dated today;
    - PostgreSQL only: two people reversing at once.
  - **Books:** debits equal credits per journal and per warehouse with all of the above in play.
- **`e2e/qa-audit-round5.spec.ts`:**
  - the bell from the keyboard (Enter, Escape, focus back);
  - the pager's disabled ends and the page announcement;
  - an axe scan of the reminders, pager, size rows and contact edit dialog at 1440 and 360 px. This needs `AXE_PATH`, as in round 4, so it skips in a normal run. With it set, every new screen scanned clean.

Gaps still open:
- deploy-time migrations and migration 013 on the real Supabase project;
- AI insights with a real provider;
- a load test with 10,000+ transactions.

The Sales and Purchases lists still load only the latest 200 transactions, so the pager never reaches older records. That needs server-side paging; it's not a bug in what was built, but it's untested at scale.

### Test runs

| Suite | Baseline (before this round) | Final (with the new tests) |
|---|---|---|
| pytest, SQLite | 379 passed, 14 skipped | 398 passed, 15 skipped, 8 xfailed (the 8 round 5 bug tests) |
| pytest, PostgreSQL (throwaway database) | 392 passed, 1 skipped (run before the merge) | 412 passed, 1 skipped, 8 xfailed |
| Playwright, full run | 70 passed, 4 failed, 5 skipped (run before the merge) | 75 passed, 1 failed, 7 skipped. The failure is the Pokhara cash money move, which fails because the local demo data has run out of Pokhara cash (section 5). The skips include the two axe scans without `AXE_PATH` |

## 7. Top 5 recommended fixes, in order

1. **BUG-021:** reserve the name "Walk-in customer", or better, find the walk-in contact by a flag, so counter sales can't land on a real customer's account.
2. **BUG-020:** refuse size orders larger than the quantity limit when saving, and turn any validation error at posting into a 422 instead of a 500.
3. **BUG-024 and BUG-025:** make the per-size rows on the PDF add up to their line. Put the rounding remainder on the largest row, and decide how VAT shows on sized lines.
4. **BUG-022 and BUG-023:** point each reminder at a page the person can open that lists the item, and add a drafts-only filter to the lists.
5. **Reseed the local demo company** before the next browser run, so data wear stops masking real failures.
