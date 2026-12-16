# Features and accounting rules

What Hisaab does today, the guarantees its books keep, and what is deliberately left out.

## Implemented workflows

- Company registration, hashed passwords, expiring HttpOnly sessions, five server-enforced roles, multiple branches/warehouses, fiscal-period locks, and append-only audit history.
- Team management for Owners: change roles, deactivate and reactivate accounts, and set temporary passwords. Deactivation and password resets end that person's sessions on every device; any user can change their own password under Settings → My account, which signs out their other devices. A company always keeps an active Owner, and Owners cannot change their own access.
- Password reset by email: "Forgot password?" on the sign-in page emails a one-time link that works for 30 minutes. The answer is the same whether or not the address has an account, only a hash of the link's token is stored, a newer link replaces an older one, and requests are rate-limited per address and per email. Saving the new password ends every session and emails a confirmation. Staff who can't reach their inbox can still ask an Owner to set a temporary password.
- Customer/supplier records, PAN validation, credit terms, invoice history, running statements, aging, partial payments, invoice allocations, and unallocated advances.
- Quotations, sales, cash sales, discounts, purchase orders, goods receipts, supplier bills, original-document-linked returns, expenses, balanced journals, and exact manual journal reversals.
- Perpetual inventory, decimal quantities, pack conversion, moving weighted-average cost, original sale-cost restoration on returns, stock transfers, adjustments, and opening stock.
- Profit/loss, balance sheet, trial balance, cash movement summary, aging, historical inventory valuation, product margins, printable reports, CSV exports, and bilingual PDF transaction records.
- English/Nepali navigation and primary workflows; BS/AD transaction-date input and display, NPR grouping, Nepal time and BS fiscal-year numbering. Some accountant-facing account names and technical CSV headers remain English. Supported calendar range comes from the pinned `nepali-datetime` library.
- CSV templates, full-file validation, preview and atomic commit for products, contacts, opening stock, and balanced opening journals. Opening journals must exclude inventory; opening-stock entries create the inventory control balance.
- Manual CSV bank reconciliation against the same account, exact signed amount, and transaction date. Optional bank-provided reference distinguishes otherwise identical statement rows.
- Evidence-linked insights for collections, reorder thresholds, no recorded sales for 60 days, product margin changes, customer concentration, and comparable-period gross profit.
- Optional AI explanations through an HTTPS OpenAI-compatible provider. The model receives aggregate figures and a classified topic, never raw user questions, customer identities, credentials, arbitrary SQL, or write tools. Provider failure keeps deterministic explanations and evidence available; daily request caps apply.
- Durable jobs for imports, PDF generation, and insight snapshots. Run `.venv/Scripts/python.exe -m api.worker` in a separate process, or use the `worker` service that `docker compose up -d` starts. Workers recheck tenant and user access before execution. A crashed worker transaction rolls back so a pending job can be picked up again; completed/failed jobs remain inspectable through the API.


## Accounting guarantees and intentional limits

Posting requires an `Idempotency-Key`. PostgreSQL serializes each company’s posting operations, so numbering, allocations, and stock changes are atomic. Concurrent duplicate requests return the same posted result. Posted documents, journals, ledger lines, stock movements, allocations, and audit entries cannot be edited or deleted by application operations. PostgreSQL triggers also reject mutation of these records and enforce balanced journals and inventory/control-account reconciliation at commit.

The stock ledger rejects negative quantities, negative values, future postings, and stock dates before the company’s latest posted stock date. Returns cannot exceed the original quantity. Supplier billing consumes a full goods receipt once and creates no additional stock movement. In v1, supplier billing after an unbilled purchase return is blocked for accountant review. Purchase-return cost differences are booked explicitly as stock adjustment expense.

Draft updates use `If-Match` versions; posting is always online. On-device drafts are keyed by company and user and are removed after successful server saving. The most recent 200 transactions load in the main transaction list; the API supports `limit` and `offset`. Reports use posted records, with current operational stock alerts labeled separately from historical financial figures. The cash flow report is a cash movement summary, not a statutory cash flow classification. Accounting corrections beyond linked returns and manual-journal reversals need an accountant-guided workflow.

Deferred: payroll, fixed-asset schedules, manufacturing, batch/expiry or serial tracking, foreign currency, intercompany consolidation, OCR, demand forecasting, payment-provider integrations, tax return filing, and production IRD/CBMS connectivity.


## Before production tax billing

See [launch readiness](launch-readiness.md) for the remaining IRD, accountant, customer-validation, and pilot requirements. Completion of automated tests does not establish statutory compliance or substitute for a reconciled monthly pilot close.
