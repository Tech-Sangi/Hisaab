# Quick Entry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Overview quick actions, a product-first new-sale page with explicit payment choice, and Repeat as new draft.

**Architecture:** Everything is front-end, inside the existing invoice editor (`web/transactions/Editor.tsx`) and Overview. Repeat reuses the editor's query-parameter prefill pattern (`?quote=`, `?product=`) with a new `?repeat=<docId>`; prices come from the existing `tierPrice` helper through the editor's `priced()` function. No API changes: a saved sale is still a draft that is posted from the detail page.

**Tech Stack:** React 19, React Router, TanStack Query (`useData`), Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-16-quick-entry-design.md`

## Global Constraints

- Every string goes through `t(en, ne)` with a Nepali version.
- Tap targets ≥ 44px; works at 360, 768, 1440; both themes; contrast audit passes.
- Full editor stays available: everything moved is folded, not removed.
- Nothing defaults to cash received: a new sale starts with payment "Not set" and cannot be saved until a choice is made.
- Credit ("Not paid yet") requires a named customer.
- Repeat never copies: receipts, advance, allocation, payment choice, dates, due date, number, job status, discounts, notes.
- **Deviation from spec, recorded:** the server has no part-paid sale. "Part-paid" saves the sale on credit and then opens a receipt prefilled with that sale and the paid amount for the user to confirm.

## Review Focus

1. Repeat of a sale whose product is now archived (`active === false`) or deleted: line kept, marked "No longer sold — choose a product", save blocked. (Task 3 test.)
2. A localStorage draft from before this change (no `pay_choice` key): must load as "Not set", not crash. (Task 2 test.)
3. Repeat of a sale priced by area (sizes): sizes copied, price recomputed from today's rule. (Task 3 test.)
4. Roles without a document kind (Viewer, Warehouse): quick actions they cannot use are hidden, not disabled. (Task 1 test.)
5. Repeat link opened twice / page refreshed: must not double the lines (draft key includes `rp-<id>`). (Task 3 test.)

---

### Task 1: Overview quick action strip

**Files:**
- Modify: `web/overview.tsx` (render strip right after `PageHeading`, before the first grid)
- Modify: `web/style.css` (append `.quick-actions` block)
- Test: `e2e/quick-entry.spec.ts` (create)

**Interfaces:**
- Produces: `.quick-actions` nav with links `/new/sale`, `/new/receipt`, `/new/goods_receipt`, `/new/expense`, each shown only when its kind is in `me.document_kinds`.

- [ ] **Step 1: Failing test** `overview shows quick actions an owner can use`: sign in as owner; `getByRole('navigation', { name: 'Quick actions' })` contains links named `New sale`, `Collect payment`, `Buy stock`, `Record expense` with those hrefs. Second test `viewer sees no quick actions they cannot use`: create a Viewer via `/api/v1/users` (pattern from `e2e/roles.spec.ts`), sign in, expect the four links to have count 0.
- [ ] **Step 2:** `HISAAB_WEB_URL=http://127.0.0.1:5191 npx playwright test e2e/quick-entry.spec.ts` → FAIL (navigation not found).
- [ ] **Step 3: Implement.** `<nav className="quick-actions" aria-label={t('Quick actions','छिटो काम')}>`; each link: lucide icon + label + one-line hint (`Cash, QR or credit`, `From a customer`, `Receive goods`, `Rent, fuel, wages`). Desktop: one row of four equal cells under the heading; ≤ 640px: 2×2 grid, min-height 64px. "New sale" is the filled accent cell; the others quiet. Remove the now-duplicate "New invoice" header button (keep "Excel backup").
- [ ] **Step 4:** tests pass.
- [ ] **Step 5:** commit `Overview: quick actions for sale, collection, buying and expense`.

### Task 2: Product-first sale with explicit payment choice

**Files:**
- Modify: `web/transactions/Editor.tsx`
- Modify: `web/transactions/shared.tsx` (`Draft` type gains `pay_choice`)
- Modify: `web/style.css`
- Test: `e2e/quick-entry.spec.ts`

**Interfaces:**
- Produces: `Draft.pay_choice: '' | 'cash' | 'qr' | 'part' | 'later'`; `Draft.paid_now: string` (amount for part-paid). Task 3 sets `pay_choice: ''`.

- [ ] **Step 1: Failing tests.**
  - `new sale opens with products first`: on `/new/sale` at 360×800, the `Products` heading's bounding box `y` is less than the `Transaction date` field's; the date field is inside a collapsed `<details>` whose summary text contains today's date.
  - `sale cannot be saved until payment is chosen`: add one product, press save → `role=alert` contains `Choose how this sale was paid`; nothing navigates.
  - `credit needs a named customer`: choose `Not paid yet` with walk-in → alert `Pick the customer who owes this`.
  - `part-paid opens a receipt for the paid amount`: product at Rs 300, choose `Part paid`, enter 100, pick a customer, save → URL matches `/new/receipt\?reference=.+&amount=100`; amount field shows 100.
  - `old saved draft without a payment choice still opens`: `localStorage.setItem` a draft key for `sale` with `{date, lines:[...], entries:[]}` and no `pay_choice`; open `/new/sale`; expect the page renders and payment shows `Not set`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement.**
  - For `kind === 'sale' && !editId`: render the lines section first; then a `Payment` panel (customer picker + pay choice + paid-now field when `part`); then `<details className="more-details">` holding date, due date, warehouse, VAT bill, job tracking and notes. Summary: `{date} · {warehouse name} · Change`. Other kinds and editing keep today's order.
  - Pay choice segmented control: `Cash`, `QR or cheque`, `Part paid`, `Not paid yet`; initial `''` for new sales (keep existing behaviour when `editId`/`quoteId`). Map to payload: cash → `cash_sale: true, account: '1000'`; qr → `cash_sale: true, account: '1010'`; part/later → `cash_sale: false`.
  - In `save()`, before `setBusy(true)`: block on `pay_choice === ''` and on `part|later` with no `contact_id`, using the alert copy above. Part: require `0 < paid_now < total` (`Paid now must be less than the total`).
  - After save, part → `navigate(/new/receipt?reference=${saved.id}&amount=${paid_now})`. Teach the receipt prefill (`applyReference`) to prefer `params.get('amount')` over `doc.outstanding` for `amount` and `allocation_amount`.
  - Running total + `Save draft` sticky bar at the bottom of the form on ≤ 640px, sitting above the bottom nav (`bottom: calc(var(--bottom-nav-height, 64px) + env(safe-area-inset-bottom))`).
  - Recent products: under the product search, up to 6 chips from the newest posted sales' lines (`docs.data`, kind `sale`, status `posted`), distinct active products; tapping a chip appends a line with that product (or fills the empty first line).
- [ ] **Step 4:** tests pass; existing `e2e/workflows.spec.ts` sale tests still pass (update any that relied on the default Cash choice to click `Cash`).
- [ ] **Step 5:** commit `New sale: products first, explicit payment choice, recent products`.

### Task 3: Repeat as new draft

**Files:**
- Modify: `web/transactions/Editor.tsx`
- Modify: `web/transactions/Detail.tsx` (Repeat button for posted sales)
- Modify: `web/contacts.tsx` (Repeat last sale on a customer with a posted sale)
- Test: `e2e/quick-entry.spec.ts`

**Interfaces:**
- Consumes: `Draft.pay_choice` (Task 2).
- Produces: route `/new/sale?repeat=<docId>`; `Line.repeat_old_price?: string` (display only, stripped from payload like `price_manual`).

- [ ] **Step 1: Failing tests** (create data through the API as in `e2e/workflows.spec.ts`).
  - `repeat copies items at today's price and shows the change`: post a sale of 3 × product P at 90; PATCH P's `sale_price` to 100; open the sale, click `Repeat as new draft` → editor shows quantity 3, unit price 100, text `was Rs. 90.00`, total `Rs. 300.00`, payment `Not set`, date today, no due date. GET the source sale: unchanged `total` and `version`.
  - `repeat drops archived products for repair`: archive P (`active: false`), repeat → line shows `No longer sold`, save → alert `Replace the products marked no longer sold`.
  - `repeat keeps area sizes`: sale of an area-priced product with sizes 4×6×3 → repeated line has the same sizes and total from today's rate.
  - `refresh does not duplicate repeated lines`: open repeat URL, reload → still one line.
  - `customer page offers repeat of the last sale`: on the customer's contact page `Repeat last sale` links to `/new/sale?repeat=<newest posted sale id>`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement.**
  - `repeatId = kind === 'sale' ? params.get('repeat') || '' : ''`; add `rp-${repeatId}` to the draft `key`; include it in the `source` fetch condition; `cash_sale` initial and `pay_choice` `''`.
  - In the `source` effect, when `repeatId` and the draft has no `repeat_of`: set `contact_id`, `warehouse_id`, `repeat_of: q.id` (local only, never sent), and lines mapped from `q.payload.lines` with `product_id, quantity, unit, description, sizes` copied, `discount: '0'`, `repeat_old_price: x.unit_price`, then passed through `priced()`. Nothing else copied (see Global Constraints).
  - Line render: when `repeat_old_price` differs from `unit_price`, small text `was Rs. X` beside the price; when the product is missing or `active === false`, a warning row `No longer sold — choose a product` and block save with the alert above.
  - Detail page: for `doc.kind === 'sale' && doc.status === 'posted'`, a quiet button `Repeat as new draft` → `/new/sale?repeat=${doc.id}`.
  - Contact page: for customers, `Repeat last sale` when a posted sale exists.
- [ ] **Step 4:** tests pass.
- [ ] **Step 5:** commit `Repeat a sale as a new draft at today's prices`.

### Task 4: Verify and ship

- [ ] `npx tsc -b`, `npx prettier --check`, full `npx playwright test`, `node scripts/contrast-audit.mjs http://127.0.0.1:5191`.
- [ ] Screenshots of Overview and new sale at 360, 768, 1440 in both themes; look at each.
- [ ] Push, open PR, merge when checks allow (CI is blocked by billing: say so in the PR).
