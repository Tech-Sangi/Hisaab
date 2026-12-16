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
| `offline_sale.yaml` | With the network off, a sale waits under "Waiting to send" and goes through once it's back on |

These are not run in CI yet: GitHub's Linux runners need an Android emulator step (for example
`reactivecircus/android-emulator-runner`) and a build of the app, which takes 15+ minutes per run.
