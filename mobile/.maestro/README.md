# App flows (Maestro)

End-to-end checks that tap through the real Android app. They need an emulator or a phone with a
development or preview build installed, and [Maestro](https://maestro.dev) on the computer.

Credentials are never stored here. Use a **test company** on a local or staging server, never production:

```sh
maestro test .maestro/ -e EMAIL=you@example.test -e PASSWORD='…'
```

| Flow | What it proves |
|---|---|
| `sign_in.yaml` | Sign in reaches Home with the money card |
| `cash_sale.yaml` | A cash sale with one product posts and shows the PAID stamp |
| `credit_sale_payment.yaml` | A sale on credit shows what is still due; recording the customer's payment from the bill turns it PAID |
| `quote_to_invoice.yaml` | A quotation saved as a draft turns into an invoice carrying the same customer and items, and posts as due |
| `offline_sale.yaml` | With the network off, a sale waits under "Waiting to send" and goes through once it's back on |

In CI (`.github/workflows/mobile.yml`, job `e2e`) they run on an Android emulator against a throwaway
API (`scripts/e2e_mobile_api.py`: demo company plus a counter user tied to one warehouse, with a password
made fresh each run). Locally, sign in as any user who works in a single warehouse; an owner with several
warehouses is asked to pick one, which these flows don't do.
