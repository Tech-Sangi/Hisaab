# Hisaab mobile: brief for every screen

Hisaab is bookkeeping and stock for Nepal's wholesale traders and print shops. The phone app is used by
Owners, billing/counter staff (role "Sales") and accounts staff (role "Accountant"); also "Warehouse" and
"Viewer" roles. It talks to the SAME FastAPI backend as the website (`../api/main.py`, all routes under
`/api/v1`). Data changes on either side must show on the other: that is already handled by `useLiveSync`
(polls `/changes`) plus `refreshCompany(cache, me.tenant_id)` after every save. Never keep a separate copy.

## Stack (Expo SDK 58, expo-router, React 19, TanStack Query 5, TypeScript strict)
- Routes are files under `src/app/(app)/...`. Every file there is a screen. Non-route code goes in `src/features/<area>/`.
- Data: `useData<T>(path)` from `src/lib/session.tsx` (keyed per company + warehouse). Writes: `send(path, body, headers?, method?)` /
  `api(path, init)` from `src/lib/api.ts`, then `await refreshCompany(cache, me.tenant_id)` (cache = `useQueryClient()`).
- Session: `useApp()` gives `{ me, t, colors, language, calendar, warehouse, setWarehouse, ... }`. `t(english, nepali)` for EVERY
  visible string (write real Nepali, same as the website's strings in `../web/*.tsx` where they exist).
- UI kit: `src/ui/kit.tsx` (Txt, Screen, Header, Card, Button, IconButton, Field, PasswordField, Select, SearchBox, Segmented,
  SwitchRow, Row, SectionTitle, Status, Notice, ErrorNotice, errorMessage, Empty, QueryView, Skeleton, Money, DateText,
  useDateLabel, Divider, Chip, ChipRow, Pair, Sheet, useDebounced). Also `src/ui/docs.tsx` (DocRow, DayBook, draftTotal),
  `src/lib/format.ts` (npr, nprShort, num, adLabel, bsLabel, addDays, daysBetween, initials, fiscalLabel),
  `src/lib/kinds.ts` (kindLabel, isFinance, roleLabel, docState), `src/lib/files.ts` (downloadAndShare + MIME, for PDF/CSV/XLSX),
  `src/ui/theme.ts` (space, radius, palette via `colors`). Icons: `lucide-react-native`.
- DO NOT edit shared files (src/lib/*, src/ui/*, src/app/_layout.tsx, src/app/(app)/_layout.tsx, (tabs)/_layout.tsx). If you
  need a helper, put it in `src/features/<your-area>/`. If something shared is genuinely broken, say so in your report.
- Screen pattern: `<Header title=... subtitle=... actions=.../>` then `<Screen refreshing onRefresh={() => query.refetch()}>`.
  Tab screens use `back={false}`. Every query renders loading (Skeleton), error (ErrorNotice + retry) and empty states
  (Empty with what to do next). Forms: visible labels, inline validation, keep input on error, disabled while saving.
- Navigation: `router.push('/path')` / `<Link href>` from expo-router; params via `useLocalSearchParams<{ id: string }>()`.

## Route map (link to these; they are built by different people in parallel)
- `/` Home tab, `/bills` transactions tab (Sales | Purchases), `/stock` Stock tab, `/more` More tab
- `/new/[kind]` new transaction editor; query params: `edit`, `reference`, `quote`, `advance`, `refund`, `product`, `warehouse`
  (same meaning as the website's `/new/:kind`). `/documents/[id]` transaction detail.
- `/contacts` list, `/contacts/[id]` statement, `/contacts/edit?id=` add/edit, `/search?q=`
- `/products/[id]` product detail+movements, `/products/edit?id=` add/edit, `/warehouses`
- `/reports` index, `/reports/[kind]`, `/accounting` (journals, bank reconciliation, money moves, period lock), `/insights`,
  `/notifications`, `/jobs`
- `/settings` index, `/settings/company`, `/settings/units`, `/settings/team`, `/settings/account`, `/settings/preferences`,
  `/settings/backup`

## Roles (server enforces; hide what a role can't use)
Finance = Owner, Accountant, Viewer (see costs, reports). Sales: customers + sales docs only. Warehouse: stock, purchases-side
goods, no money. Viewer: read only. Owner-only: team, company settings, audit log. `me.document_kinds` lists what the user may create.

## Design rules (read ../CLAUDE.md sections 2 and 5; summary)
Light mint "ledger paper" background, white cards, forest-green primary actions, lime `colors.stamp` reserved for money that has
landed (totals). No emoji, no gradients/glows, no ALL-CAPS eyebrows, no stat-row filler, no "→" on buttons, no buzzwords.
Plain specific copy ("Record payment", not "Submit"). One primary action per screen. Tap targets >= 44px. Money via `npr()`
right-aligned in `Txt numeric`. Dates via `DateText`/`useDateLabel` (follows AD/BS choice). Accessibility labels on icon buttons.

## Done means
`npx tsc --noEmit` in `mobile/` has no errors in YOUR files. Report: files created, endpoints used, anything from the website you
left out and why.
