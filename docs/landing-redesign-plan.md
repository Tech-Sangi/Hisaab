# Hisaab Landing Page Redesign Plan

## Step 1: Ground It in the Subject

1. **What the product is:** Hisaab — billing, stock and accounting software for shops, wholesalers and print shops in Nepal, with Nepali language support, BS (Bikram Sambat) dates, lakh/crore grouping, and double-entry bookkeeping automated from simple bills.

2. **Who uses it and in what situation:** A shop owner in Kathmandu or a wholesaler in Birgunj, standing at their counter between customers, phone in hand, needing to record a sale, check stock, or see who owes them — fast, in their language, with dates that match their fiscal year.

3. **The one job of this screen:** Show a visitor *exactly* how Hisaab turns a handwritten bill into a clean ledger — so they understand the product in 10 seconds and click "Start Free Trial."

---

## Step 2: Mine the Subject's World for Visual Ideas

From the world of Nepali trading businesses (bahi-khata, wholesale, print shops):

| # | Element | Design Translation |
|---|---------|-------------------|
| 1 | **Bahi-khata ledger pages** — hand-ruled grids, red/blue ink margins, handwritten Devanagari entries | The core visual metaphor: ruled paper texture, red margin lines, ink-on-paper feel |
| 2 | **Chuna (lime) markings** — white chalk/lime lines on dark cloth bags, cotton bales, timber | Accent color: lime/chuna white (#E8F5E9 → #A8D5BA) for highlights, not neon |
| 3 | **Brass weights & scale pans** — tarnished gold, precise, trusted | Secondary accent: aged brass (#B8860B → #DAA520) for trust signals, CTAs |
| 4 | **Handwritten Devanagari chalkboards** — dusty, legible, imperfect | Typography: Anek Devanagari for Nepali, Plus Jakarta Sans for UI — both variable, human |
| 5 | **Cloth ledger covers** — deep indigo, forest green, maroon with gold blocking | Dark mode surfaces: indigo-black (#0D1B2A), forest (#1B2A1B), not generic #0B0B0B |
| 6 | **Talc powder on hands** — dry, matte, functional | Matte surfaces, no glassmorphism, no glow blobs — tactile, paper-like |
| 7 | **Red ink for credit/dues (udhar)** — urgent, visible | Signal red (#C62828) only for "money at risk" — not generic error red |
| 8 | **Lakh/crore grouping (1,00,000 / 1,00,00,000)** | Number formatting as a visible feature — show it in the demo |
| 9 | **BS date calendar (Bikram Sambat)** — 2081/2082, mid-April new year | Calendar widget showing BS/AD dual dates as a signature interaction |
| 10 | **Print shop proof sheets** — registration marks, crop lines, color bars | Subtle print-inspired registration marks as decorative anchors (restrained) |

---

## Step 3: Compact Design Plan

### Color: 6 Named Hex Values (Light + Dark)

| Role | Light | Dark | Source |
|------|-------|------|--------|
| **Background** | `#FAFBF8` (matte paper) | `#0D1B2A` (indigo ledger cover) | Bahi-khata paper, cloth cover |
| **Surface** | `#FFFFFF` (card/paper) | `#1B2A1B` (forest page) | White ledger sheet, forest page |
| **Ink (primary text)** | `#1A2E1A` (forest ink) | `#E8F5E9` (chuna white) | Handwritten forest-green ink |
| **Muted ink** | `#5A6E5A` | `#A8C9A8` | Faded pencil notes |
| **Accent (primary action)** | `#2E7D32` (deep forest) | `#A8D5BA` (lime/chuna) | Chuna markings, approved entries |
| **Signal (money at risk)** | `#C62828` (vermilion) | `#EF5350` (bright red) | Red ink for udhar/dues |
| **Trust (secondary)** | `#B8860B` (aged brass) | `#DAA520` (warm gold) | Brass weights, scale pans |

**No:** neon lime, purple aurora, gradient text, glassmorphism, radial glows.

### Type: Two Families, Clearly Distinct

| Role | Family | Why |
|------|--------|-----|
| **UI / Latin / Numbers** | **Plus Jakarta Sans Variable** (wght 400–700) | Geometric but human, excellent numerals for lakh/crore, distinct from Devanagari |
| **Nepali / Display** | **Anek Devanagari Variable** (wght 400–700) | Designed for UI, legible at small sizes, variable for headlines |

**Scale (clamp-based, fluid):**
- Display: `clamp(2.5rem, 5vw, 4.5rem)` / 1.1 line-height / tight tracking (-0.02em)
- H1: `clamp(1.75rem, 3.5vw, 2.5rem)` / 1.2
- H2: `clamp(1.35rem, 2.5vw, 1.75rem)` / 1.3
- Body: `1rem` / 1.6 / max-width 70ch
- Small: `0.875rem` / 1.5

**No:** Inter/Geist/Poppins, single colored word in headline, ALL-CAPS eyebrows, monospace for decoration, middle-dot meta strings.

### Layout: Asymmetric, Ledger-Inspired

**Concept:** "Open bahi-khata" — left page = narrative, right page = live demo. Not centered hero. Not bento grid.

```
┌─────────────────────────────────────────────────────────────────┐
│  NAV: Hisaab logo (left) · [Features] [Pricing] [Nepali] [Try] │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────────────────┐  ┌────────────────────────────┐  │
│  │                          │  │                            │  │
│  │   LEFT PAGE (narrative)  │  │  RIGHT PAGE (live demo)    │  │
│  │                          │  │                            │  │
│  │  • Red margin line       │  │  • Interactive LedgerDemo  │  │
│  │  • Headline in Devanagari│  │    (bill → ledger lines)   │  │
│  │  • 3 value props         │  │  • BS/AD date toggle       │  │
│  │  • Primary CTA           │  │  • Lakh formatting visible │  │
│  │                          │  │                            │  │
│  │  Ruled paper texture     │  │  Ruled paper texture       │  │
│  └──────────────────────────┘  └────────────────────────────┘  │
│                                                                 │
├─────────────────────────────────────────────────────────────────┤
│  "A trading day" — 3 horizontal feature rows (alternating L/R) │
├─────────────────────────────────────────────────────────────────┤
│  "Records that stay honest" — 4 rules as ledger entries        │
├─────────────────────────────────────────────────────────────────┤
│  Pricing teaser + FAQ + Nepali/BS badges                       │
├─────────────────────────────────────────────────────────────────┤
│  FOOTER: minimal, no 4-column template                         │
└─────────────────────────────────────────────────────────────────┘
```

**Mobile (≤640px):** Stack pages → narrative first, demo second. Demo stays interactive.

### Signature Move: The Live Bill → Ledger Transform

**One memorable thing:** An interactive animation where a handwritten-style bill (Devanagari + Latin, BS date, lakh formatting) *writes itself* into double-entry ledger lines — debit/credit, red margin, running balance — with chuna-lime highlight on the balanced line. User can:
- Toggle BS/AD date
- Switch Nepali/English
- See lakh/crore formatting live
- Tap "Next bill" for another example (wholesale, print shop, retail)

Everything else is quiet. No other animations on load.

### Principles (3 Rules Unique to Hisaab)

1. **Paper over pixels:** Every surface feels like a ledger page — ruled lines, matte texture, ink bleed, margin rules. No glass, no glow, no floating blobs.
2. **Nepali first, not an afterthought:** Devanagari headlines, BS dates, lakh grouping, and Hindi/English copy are primary — not tucked in a dropdown.
3. **Trust is visible:** Show the double-entry. Show the red ink for dues. Show the balanced line. The demo *is* the proof.

---

## Step 4: Review Against Banned-by-Default List (Section 2)

| Banned Pattern | Status | Reason if Kept |
|----------------|--------|----------------|
| Near-black + neon accent | ❌ Removed | Using indigo/forest paper tones + chuna lime + brass |
| Radial glow / aurora blobs | ❌ Removed | No decorative glows |
| Grid/dot-matrix filler | ❌ Removed | Ruled paper lines are *content* (ledger structure) |
| Gradient text / glowing outlines | ❌ Removed | Solid ink colors only |
| Glassmorphism cards | ❌ Removed | Matte paper surfaces |
| Warm cream + serif + terracotta | ❌ Removed | Distinct palette from subject |
| Inter/Geist/Poppins default | ❌ Removed | Plus Jakarta Sans + Anek Devanagari chosen deliberately |
| One colored word in headline | ❌ Removed | Full Devanagari headline in ink color |
| ALL-CAPS eyebrow labels | ❌ Removed | No eyebrows |
| Monospace for decoration | ❌ Removed | Monospace only for number formatting demo |
| Centered pill hero + 2 CTAs | ❌ Removed | Asymmetric open-ledger layout |
| "Trusted by" logo row | ❌ Removed | No placeholder logos |
| Bento grid of identical cards | ❌ Removed | Asymmetric feature rows |
| Stat rows (10K+ users...) | ❌ Removed | No vague stats |
| Testimonial cards with CEO badge | ❌ Removed | No testimonials section |
| Numbered process row (01/02/03) | ❌ Removed | "A trading day" is temporal, not sequential |
| Logo/hashtag marquee | ❌ Removed | None |
| 4-column template footer | ❌ Removed | Minimal footer |
| Empty "Technology" section | ❌ Removed | Every section has a job |
| Stock planets / 3D blobs | ❌ Removed | Custom ledger demo only |
| Fake cursors / collaboration tags | ❌ Removed | None |
| Emoji / tinted Lucide icons | ❌ Removed | Custom SVG icons from subject (scale, ledger, calendar) |
| Fade-slide-up on every section | ❌ Removed | Only signature demo animates |
| Buzzword copy (Seamless, Unlock...) | ❌ Removed | Plain language from user's POV |
| Lorem ipsum / Logoipsum | ❌ Removed | Real copy, real data |
| Typos | ❌ Removed | Will verify |

---

## Step 5: Build Plan (Files to Modify)

### New Files
- `web/site/components/LedgerPage.tsx` — The signature interactive demo (extract from landing.tsx, enhance)
- `web/site/components/TradingDayRow.tsx` — Feature row component
- `web/site/components/HonestRules.tsx` — "Records that stay honest" section
- `web/site/components/NepaliBadges.tsx` — Language/BS/date badges
- `web/site/components/PricingTeaser.tsx` — Pricing + FAQ
- `web/site/landing-new.tsx` — New landing page composition

### Modified Files
- `web/style.css` — Add landing-specific tokens, ruled paper texture, animations
- `web/site/layout.tsx` — Update nav for new structure (minimal changes)

### Deleted
- `web/site/landing.tsx` — Replace with `landing-new.tsx` (rename after verify)

---

## Step 6: Motion Design (Restrained)

| Element | Motion | Trigger | Reduced Motion |
|---------|--------|---------|----------------|
| Bill → Ledger transform | Line-by-line write-in (staggered 120ms) | Auto on load, replay on "Next bill" | Instant appear |
| BS/AD toggle | Slide + number morph | User click | Instant switch |
| Nepali/English switch | Text cross-fade | User click | Instant switch |
| Feature row reveal | None (static) | — | — |
| Rules list | None (static) | — | — |
| Nav underline | Slide on hover | Hover | None |
| CTA press | Scale 0.98 | Active | None |

**One orchestrated moment:** The bill→ledger transform on first load. Everything else is instantaneous response to user action.

---

## Step 7: UX Quality Floor Checklist

- [ ] One primary action per screen (Try Free → starts demo/signup)
- [ ] Navigation ≤7 items, current location visible
- [ ] Loading, empty, error, success, disabled states for demo
- [ ] Visible labels, inline validation, preserved input
- [ ] Works at 360px, 768px, 1280px, 1440px+
- [ ] WCAG AA contrast (4.5:1 body, 3:1 large/UI)
- [ ] Visible keyboard focus, semantic HTML, alt text
- [ ] `prefers-reduced-motion` respected
- [ ] Tap targets ≥44px
- [ ] No console errors
- [ ] Keyboard-only walkthrough works
- [ ] Automated a11y scan passes
- [ ] No horizontal scroll at 360px
- [ ] Links/buttons go where they say

---

## Step 8: Restraint Pass (Before Ship)

Remove at least one decorative element that doesn't serve the brief.

**Candidate removals:**
- Registration marks from print shop inspiration (if they feel decorative)
- Ruled texture on feature rows (keep only on hero pages)
- Brass accent on secondary buttons (keep only on primary)

---

## Implementation Order

1. **Tokens & base styles** in `style.css` (color, type, ruled paper, motion keyframes)
2. **LedgerPage component** — signature demo with full interactivity
3. **Landing composition** — `landing-new.tsx` with all sections
4. **Feature rows, Rules, Badges, Pricing** — supporting components
5. **Responsive + a11y + reduced motion** verification
6. **Screenshot audit** at 360/768/1440px
7. **Anti-vibe audit** against Section 2
8. **Restraint pass** — remove one thing
9. **Replace landing.tsx** → deploy