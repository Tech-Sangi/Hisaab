# Play Store listing draft: Hisaab

> **Draft. The team must check this before anything is published.** Everything here describes
> what the code in this repo does. Things only the team can provide are marked **TODO**.

## App details

| Field | Value |
|---|---|
| App name (≤30) | Hisaab |
| Package | `np.com.techsangi.hisaab` |
| Category | Business |
| Contact email | **TODO**: a team address people can write to (Play requires one) |
| Website | https://hisaab.techsangi.com.np |
| Privacy policy URL | https://hisaab.techsangi.com.np/privacy.html (`public/privacy.html`; its own header says to review it before release) |
| Account deletion URL | https://hisaab.techsangi.com.np/delete-account.html (`public/delete-account.html`) |
| Contains ads | No |
| In-app purchases | No |

## Short description (≤80 characters)

```
Sales bills, payments and stock for your shop, in sync with the Hisaab website.
```
(79 characters)

## Full description (≤4000 characters)

```
Hisaab keeps a shop's books on the phone: what you sold, who still owes you, what you owe suppliers, and what is left in stock. It works with the same company as the Hisaab website, so a bill made at the counter shows up on the office computer within seconds, and the other way round.

Made for the people who run the counter and the books
• Owners see today's takings, money owed to them, overdue bills and profit.
• Billing staff make sales, take payments and share the bill as a PDF.
• Accounting staff record supplier bills, pay suppliers and check the reports.
• Warehouse staff receive goods and move stock, without seeing prices.
Each person sees only what their role allows. The Owner decides who joins.

Sales and bills
• Make a cash or credit sale in a few taps. Pick the customer, add products, done.
• Scan a product's barcode instead of typing its name.
• No internet? Finish the sale anyway. It waits on the phone and goes to your books when you're back online.
• Set when it's due: on receipt, 7, 15 or 30 days, or the customer's own credit terms.
• Turn a quote into an invoice. Keep drafts and finish them later.
• Share the bill as a PDF on WhatsApp, email or anything else on the phone.
• Print a receipt on a 58 mm or 80 mm thermal printer through Android's printing.

Money owed
• "Needs you" on the home screen lists late customers, supplier bills coming due and drafts, most urgent first.
• Remind a customer on WhatsApp with the amount and bill number already written, in English or Nepali.
• Record payments by cash or bank and see each customer's balance.
• An optional 9:00 morning reminder of what needs you.

Stock
• Stock by warehouse, with low-stock warnings and reorder levels.
• Receive goods and move stock between warehouses.

Reports
• Profit and loss, cash flow, who owes you and for how long, what you owe suppliers, product margins and stock value, for this month, last month or the fiscal year.

Made for Nepal
• Amounts in rupees with lakh grouping (Rs. 1,38,130).
• English and Nepali, and Bikram Sambat or AD dates.
• Light and dark themes.

Your data
• No ads and no tracking.
• Delete your account yourself from Settings › My account.

A Hisaab company account is needed. You can create one in the app.
```

Before publishing, check every line of the description against the release build. Remove anything the build doesn't do (the BS/AD date setting and the listed reports were checked against `mobile/src` on 2026-12-16).

## Graphics (in this folder)

| Asset | File | Play requirement |
|---|---|---|
| App icon | `play-store-icon-512.png` | 512×512 PNG |
| Feature graphic | `feature_graphic_1024x500.png` | 1024×500 PNG/JPG |
| Phone screenshots | `screenshots/01_home.png` … `08_stock.png` | 2–8, 9:16, 1080×1920 |
| Phone screenshots, Nepali listing | `screenshots-ne/01_home.png` … `08_stock.png` | same, for the ne-NP translation of the listing |

The screenshots come from the local demo data ("Himalaya Trading Co."), shown in the web preview at 360 dp. Re-take them on a real Android device or emulator before release, so the status bar and system fonts are real.

## Data safety form (answers taken from `public/privacy.html` and the code)

**Does the app collect or share user data?** It collects data. It does not share data with third parties for their own use. Hosting providers (Vercel, Supabase) and the email service process data on Tech Sangi's behalf, and Play counts those as service providers, not "sharing".

| Data type (Play category) | Collected | Shared | Required / optional | Why |
|---|---|---|---|---|
| Personal info › Name | Yes | No | Required | Account management |
| Personal info › Email address | Yes | No | Required | Account management, password reset emails |
| Personal info › User IDs | Yes | No | Required | Account management (account and session ids) |
| Financial info › Purchase history / Other financial info | Yes | No | Required | App functionality: the company's bills, payments, customers, suppliers and stock that users enter |
| App activity › Other actions | Yes | No | Required | App functionality: the activity log of who changed which record |
| App info and performance › Crash logs, Diagnostics | Only in a build with `EXPO_PUBLIC_SENTRY_DSN` set, and only if the person turns on "Send crash reports" | No (Sentry is a service provider) | Optional | Fixing crashes. Error, app version, phone model; no names, amounts or typed text (`mobile/src/lib/crash.ts`) |
| Location, contacts, photos, videos, audio, health, messages, web history | No | — | — | Location, contacts and microphone are never requested. The camera is used only on-device to read a barcode; no image is stored or sent, so Play does not count it as collected |
| Device or other IDs, analytics | No | — | — | No advertising ID, no analytics SDK |

- **Encrypted in transit:** Yes (HTTPS).
- **Users can request deletion:** Yes, in the app (Settings › My account › Delete my account) and on the web (link above). Name, email and login are erased. Bills a user made stay in the company's books, marked as made by a former user. The deletion page says this, and the Data safety form must say it too.
- **Crash reports:** if the release build won't include a Sentry DSN, answer "No" for crash logs and diagnostics. **TODO**: decide this before filling in the form.
- **Camera permission:** Play shows the camera permission on the listing. Its purpose is reading barcodes on the New sale and product screens.
- **Optional AI insights:** if turned on server-side, company-wide totals (no names or bill numbers) go to an AI provider. **TODO**: confirm whether this is on in production. If it is, check whether Play treats it as "sharing" and name the provider in the privacy policy.

## Other Play Console items

- **App access:** reviewers need a login. **TODO**: create a demo company on production (or the staging the release build points at) and give its credentials only in the Play Console's App access form, never in this repo.
- **Content rating:** business/productivity app, no user-generated public content, no gambling or violence. Expect "Everyone".
- **Target audience:** 18+ (business owners and staff). Not designed for children.
- **Financial features declaration:** the app is bookkeeping software. It does not move money, give loans or hold funds. Answer the declaration that way.
- **Government apps / news / health:** not applicable.
