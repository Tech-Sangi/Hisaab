# Quick entry: overview actions, product-first sale, repeat as draft

Source: Hisaab product review handoff (15 Dec 2026), sections 4, 10, 11 and the Entry 5.5/10 score.

## Intent

Recording everyday work takes too long. A cashier scrolls past dates, warehouse and credit terms
before adding a product, the Overview offers only "New invoice", and a regular customer's order must
be typed again from scratch. The first pilot demo needs: same customer, same basket, today's price,
what was paid and what is still owed.

## Goals

1. Quick action strip on Overview: New sale, Collect payment, Buy stock, Record expense. Above the
   cash card; a 2×2 grid of large buttons on phones.
2. Product-first sale: on the new-sale page the item search, recent products and running total come
   first. Date (today), default warehouse and walk-in customer are prefilled and folded into a
   Details row. Review stays visible above the bottom navigation on phones. Payment is Paid,
   Part-paid, Credit or Not set; Credit needs a named customer; nothing defaults to cash received.
3. Repeat as new draft (QE-01): a Repeat action on a posted sale and on a customer opens a new draft
   with the same items and units at today's prices, with changed prices shown old → new. Payment,
   advance, dates, number, job status and approvals are cleared. The source document is unchanged.

## Non-goals

Paste/voice/scan entry (QE-02), keyboard shortcuts and command menu, WebMCP, new job modules,
pack-size change detection beyond showing the current unit, a feature-flag system.

## Anti-goals

- A preview or opened draft that changes stock or the ledger.
- Copying an old receipt, advance or approval into the repeat.
- Silently picking a product when the source product is archived or missing: flag the line.
- Treating unspecified payment as cash received.

## Constraints

- Keep the existing full editor reachable for complex work (it is the fallback).
- Prices come from the existing catalogue/pricing code on the server; no price maths in new UI code.
- Follow CLAUDE.md design rules; 44px tap targets; works at 360/768/1440; both themes.

## Approaches

- **A. Restructure the existing editor** for sales (products first, details folded) and drive
  Repeat through a `?repeat=<id>` query parameter like the existing `?quote=` and `?product=`
  prefills. Least new code; one form to maintain. **Chosen.**
- B. A separate Quick Entry screen beside the full form. Two forms to keep in step; risk that prices
  or validation drift.
- C. A modal "quick sale" on Overview. Cramped on phones and hides the review step.

## Left to the builder

Exact component split inside the editor, recent-products source (recent posted sale lines is fine),
copy wording within the product's voice, test file layout.
