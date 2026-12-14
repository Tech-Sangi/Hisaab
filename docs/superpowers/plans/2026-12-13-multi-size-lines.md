# Several sizes on one bill line: implementation plan

> For agentic workers: executed inline (superpowers:executing-plans). Steps use checkboxes.

**Goal:** Lines for area-priced products carry a list of sizes; the server derives quantity and discount from them; the PDF and job ticket print one row per size.

**Architecture:** A new `SizeIn` schema and a pure `size_area()` helper in `api/sizes.py`. `Item` derives `quantity` and `discount` from `sizes`. `validate_refs` checks the product. Posting and draft preview keep `sizes` on the stored line. The PDF prints sub-rows. In the web form, `LinePricing` becomes a list of size rows, and the quantity and discount boxes are hidden on those lines.

**Spec:** docs/superpowers/specs/2026-12-13-multi-size-lines-design.md

## Global constraints
- Sizes only on `sale` and `quotation` lines, only for products with `pricing.method == "area"`.
- `dim` is ft or in for sqft products, m or cm for sqm products. Factors: ft 1, in 1/12, m 1, cm 0.01.
- Each row's area is width·f × height·f × copies, rounded half-up to 0.01, and must be above 0.
- Line quantity = sum of the areas. Line discount = sum of the row discounts. Each row's discount is at most area × unit price.
- At most 50 rows; copies a whole number from 1 to 100000; line unit must be "base".

## Review focus
1. A browser that sends a quantity or discount different from the sizes: the server's figures win.
2. Mixed units (ft on a sq m product): refused with a plain message.
3. A size so small that its area rounds to 0.00: refused.
4. A draft with sizes reloaded for editing: the sizes come back.
5. A quotation converted to an invoice: the sizes are copied.

### Task 1: Server: schema, area helper, product checks, stored sizes
**Files:** create `api/sizes.py`; modify `api/schemas.py` (Item, SizeIn), `api/accounting.py` (validate_refs, posting line dict); test `tests/test_line_sizes.py`.
- [ ] Tests:
  - posting a sale with three sizes sets quantity 236.00 and discount equal to the row sum;
  - the total comes out as expected;
  - the posted line keeps its `sizes`;
  - a wrong quantity sent from the browser is overridden;
  - mixed dims give 422;
  - sizes on a non-area product give 422;
  - sizes on a purchase give 422;
  - a row discount above the row value gives 422;
  - a tiny area gives 422;
  - more than 50 rows give 422.
- [ ] Watch them fail, implement, watch them pass.

### Task 2: PDF and job ticket rows
**Files:** `api/pdf.py`, `api/accounting.py` (draft_preview keeps sizes), `api/main.py` (ticket keeps sizes); tests in `tests/test_line_sizes.py`.
- [ ] Tests:
  - the posted PDF has the row text "4 × 4 ft × 2 copies = 32 sq ft" and each row's amount;
  - the draft PDF shows the same rows;
  - the job ticket shows the sizes and no prices.
- [ ] Watch them fail, implement, watch them pass.

### Task 3: Web form
**Files:** `web/pricing.tsx`, `web/transactions.tsx`, `web/style.css`; browser test `e2e/line-sizes.spec.ts`.
- [ ] Browser test: on a size-priced product, the Quantity box is absent; add three sizes; the line shows "Total 236 sq ft"; save; the draft page lists the line at 236 sq ft.
- [ ] Implement: size rows with Add size and Remove; the payload sends `sizes`; the quotation conversion copies sizes.
- [ ] Screenshots at 1440 and 360 px; then the full suites.
