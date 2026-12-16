# Phone app: builds and over-the-air updates

The Android/iOS app lives in `mobile/` (Expo). Run every command below from `mobile/`.

## Which server a build talks to

| Build | Update channel | Server |
|---|---|---|
| `preview` APK (testing, sideloaded) | `preview` | staging, `extra.stagingApiUrl` in `app.json` |
| `production` (Play Store / App Store) | `production` | the live site, `extra.apiUrl` |
| local dev | none | `EXPO_PUBLIC_API_URL`, if set |

The app reads its channel when it starts (`src/lib/api.ts`). That way an over-the-air update to a
preview build keeps talking to staging even though `eas update` doesn't apply the `env` in `eas.json`.

The live site must run a version with the mobile API (`/api/v1/changes`, bearer sign-in) before a
production build can sign in. Until then, the app says the server doesn't support the phone app yet.

## One-time setup (needs the project owner's Expo account)

```powershell
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest update:configure
```

`init` writes the EAS project ID into `app.json`. `update:configure` adds `updates.url`. Commit both
changes. Without them, `expo-updates` is built in but switched off, so builds work and never check for updates.

## Builds

```powershell
npx eas-cli@latest build --profile preview --platform android
npx eas-cli@latest build --profile production --platform android
```

Installing a new build is required once after setup. A build made before `expo-updates` was added can't
receive updates.

## Sending an update

```powershell
npx eas-cli@latest update --channel preview --message "What changed"
```

- Phones check when the app opens and download in the background, so the update shows on the next open.
- The runtime version uses the `fingerprint` policy, so an update only reaches builds with the same
  native code. Native changes (a new native module, an SDK upgrade, permissions, the icon or splash) need
  a new build, not an update.
- Send updates only from code that passed the Mobile app CI, and send to `preview` first. An update skips
  store review, so a broken one reaches every phone on that channel.
- Undo a bad update with `npx eas-cli@latest update:rollback`.
- Don't set `EXPO_PUBLIC_API_URL` in your shell when you publish: it would be baked into the update and
  override the channel's server.
