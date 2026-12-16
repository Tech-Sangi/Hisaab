# Mobile usability

Source: handoff sections 3 (Mobile 6.5/10), 4 and 10 ("Mobile acceptance"). Builds on PR #83 (quick entry).

## Intent

Counter staff do the day's work on a phone, often one-handed: start a sale, collect a payment, check a job.
Today every page opens under two header rows (~115px), the actions people need are not reachable from every
page, some pages put rare buttons before the content, Accounting's buttons overflow, and Jobs makes you scroll
through one stage to see the next.

## Goals (phones, ≤ 640px unless stated)

1. **One-row header:** logo, search, bell. Calendar, theme and language move into the More drawer. The
   warehouse picker becomes a compact control under the header, hidden when there is one warehouse.
2. **Centre "New" button** in the bottom bar opening a sheet with New sale, Collect payment, Buy stock,
   Record expense (only those the role may create). Escape and the backdrop close it; focus returns to New.
3. **Content first:** Overview puts quick actions before Excel backup; Sales shows New invoice plus a
   "More actions" menu for Quotation, Sales return, Customer receipt; Accounting's buttons never overflow.
4. **Jobs stage tabs:** one tab per stage with its count; one stage shown at a time. Desktop unchanged.
5. **Keyboard-safe entry:** money and quantity fields open the number pad (`inputMode="decimal"`); while
   the on-screen keyboard is open the bottom bar and the sale save bar step aside so the focused field,
   its error and the total stay visible.
6. **No sideways scroll** at 360, 375 and 390px on every page.

## Non-goals

Native app, offline sync changes, gestures/swipe navigation, redesign of desktop.

## Approaches

- **A. CSS-first with small components in the existing shell** (drawer gets display settings; tab bar
  gets a New button and sheet; per-page tweaks). Chosen: smallest change, desktop untouched.
- B. Separate mobile layout/router. Two UIs to maintain.
- C. Bottom-sheet framework / new dependency. Unneeded for four links.

## Left to the builder

Icons, exact spacing, sheet animation (respect reduced motion), test file layout.
