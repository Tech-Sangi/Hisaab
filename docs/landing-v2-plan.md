# Landing page v2: "From scattered records to financial clarity"

## 1. Grounding
1. **Product:** billing, stock and double-entry books for shops, wholesalers and print shops in Nepal (web app, phone-friendly, English/Nepali, BS dates).
2. **Who / situation:** the owner of a kirana, a distributor or a print press, deciding whether to move off the bahi-khata or compare against Tigg/Swastik. Often on a phone between customers; sometimes at a laptop in the evening.
3. **Job of the page:** in a few seconds, show what happens to one sale inside Hisaab, then get the visitor to book a demo (contact Tech Sangi) or explore the features.

## 2. Research notes (what we take, what we leave)
| Reference | Take | Leave |
| --- | --- | --- |
| Liveflow, Puzzle, Magic Beans | Real product UI as the hero art, with detail cards pulled forward from it (2.5D) | Stock lifestyle photos, AI badges |
| Open Money (Motion agency) | Small UI animations that each explain one thing | 40 of them; purple-glow surfaces |
| Clear Street | One confident colour field, large type, scroll-paced reveals | Giant vague claims |
| Stripe | Density of real numbers in the hero | Gradient ribbon, logo row |
| Mercury Command | Narrative launch structure | WebGL particle field (means nothing to a shopkeeper) |
| AI-in-banking (videinfra) | — | Did not render past its loader in our browser; not assessed |
| Tigg | Shows the product in the hero; a demo account | Centred hero, free-trial CTA, an **IRD-verified** claim Hisaab cannot make |
| Swastik | Feature breadth | Dated corporate blue, feature lists as icon walls |
| techsangi.com.np/products/hisaab | Confirms the real claims: cash/bank/QR/cheque, Excel backups, PDF statements, insights | Orange accent (Tech Sangi's, not Hisaab's) |

## 3. Verified facts the page may claim (from the code)
- Sales, quotations, returns, purchases, goods receipts, supplier bills, expenses, payments (cash, bank, QR, cheque).
- Moving-average stock across several warehouses; reorder levels.
- Double-entry posting, immutable posted entries, reversals, period locks, audit trail, five roles.
- Reports: P&L, balance sheet, trial balance, cash flow, aging, stock value, margins; CSV export, Excel backup, PDF bills and statements.
- Job orders board (received → designing → production → ready → delivered).
- Insights: rule-based cards from the company's own figures; a written AI answer only when an AI provider is configured.
- English/Nepali, BS/AD switching, fiscal year from 1 Shrawan, lakh grouping.
- **Not** to claim: IRD certification, VAT tax invoices (switched off), bank feeds, payment gateways, customer counts, testimonials. The old hero said "VAT bills"; removed.
- Prices are marked as placeholders in `content.ts`; the teaser reuses them as the /pricing page already does.

## 4. Subject's world (visual source)
Red cloth bahi-khata with ruled columns · carbon-copy bill books (white/pink copies) · a spike file of receipts · a Casio calculator · the violet rubber chhap · a cheque leaf · a Fonepay/eSewa QR standee at the counter · chalk tallies on godown sacks · the Nepali patro (BS calendar) · lakh-grouped figures.

## 5. Design plan
**Colour (light)**
| Token | Hex | Role |
| --- | --- | --- |
| Ivory | `#F8F7F2` | page background (brief) |
| Forest | `#102F28` | headings, the dark "books" stage of the scroll scene |
| Charcoal | `#1B211F` | body text |
| Lime | `#C3EF4D` | fills only: primary CTA, "posted" moments, current-step marker (brand lime, kept) |
| Readable green | `#1F6B45` | green text and links on ivory |
| Khata red | `#B23A2E` | money at risk, the red ledger cover in stage 1 |
| Chhap violet | `#5B3A9E` | the stamp only |
Dark mode keeps the existing lime-on-ink palette.

**Type:** Plus Jakarta Sans Variable (already the brand face; Geist is on CLAUDE.md's avoid list) for everything Latin; Anek Devanagari for Nepali. Scale 14 / 16 / 18 / 22 / 30 / 46 / 72, tabular figures for every amount.

**Layout options**
```
A (chosen) asymmetric                    B (rejected) centred
| copy (5 cols) | dashboard (7) ->bleed |  |      headline centred      |
| CTA  CTA      |  [stock card]  [feed] |  |  CTA CTA                   |
                                          |  [ screenshot below fold ] |
```
B is the centred-hero tell and pushes the product below the fold on a laptop.

**Signature move:** the scroll scene. A forest-green stage where the paper objects of a Nepali shop are scrubbed by scroll into records, then connected, then assembled into the Hisaab overview. Sticky positioning (no scroll-jacking); GSAP ScrollTrigger scrubs it on desktop; phones and reduced motion get five stacked static frames.

**Everything else stays quiet:** the hero dashboard plays its six beats once and rests (replay button); feature tiles animate once when they first come into view; no hover-lift, no glow, no blobs.

**Principles**
1. Every number on the page adds up: one demo-data module, totals derived and asserted.
2. Paper from a Nepali shop becomes the product UI; no stock imagery or 3D.
3. Say what Hisaab does not do as plainly as what it does.

**Review against CLAUDE.md §2**
- Bento grid: kept because the brief asks for it; tiles differ in size and each holds a different working mini-UI, not icon+title+blurb.
- Numbered stages: the scroll scene really is a sequence (paper → records → connected → assembled → overview).
- Removed from the brief: testimonials and logo rows (none exist), Three.js (no scene earns it), Rive/Lottie (CSS/SVG is enough), stock "realistic imagery" (we have no real photos; fake ones would be the tell).

## 6. Sections
1. Nav (existing; "Book a demo" added as the primary action).
2. Hero + `HeroDashboard` (sale → revenue → stock → payment account → summary → activity).
3. `LedgerTransformation` (signature).
4. `AnimatedFeatureGrid` (invoice, sales & purchases, stock, money in four places, aging, double entry, jobs, reports, insights, exports).
5. `FinanceEcosystem`: pick a transaction, see everything it touches.
6. `LocalizedAccountingPreview`: the existing interactive LedgerPage (Nepali/English, BS/AD, lakh, chhap stamp).
7. `IndustryShowcase`: kirana / wholesaler / print shop scenarios.
8. Trust: `HonestRules` (real protections and the IRD status).
9. `PricingTeaser` (existing).
10. FAQ (from `content.ts`).
11. `ProductCTA` + footer.

CTAs: "Book a demo" → `/contact`; "Explore Hisaab" → `/features`; pricing → `/pricing`; sign in → `/login`.

## 7. Motion tokens
Press 180 ms · micro 260 ms · enter 520 ms · product 760 ms · scene = scroll progress. Easing: `cubic-bezier(.2,.7,.2,1)` out, `cubic-bezier(.65,0,.35,1)` in-out. Transform/opacity/clip-path only; animations pause off-screen; `prefers-reduced-motion` shows final states.

## 8. Dependency
`gsap` (ScrollTrigger), loaded with a dynamic import inside the scroll scene only, so it never blocks first paint or the prerendered HTML.
