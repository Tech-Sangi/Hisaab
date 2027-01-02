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
  The Mobile app CI runs on pull requests and on main; for a branch with no pull request, run it by hand
  (Actions > Mobile app > Run workflow), which always builds a fresh APK.
- Undo a bad update with `npx eas-cli@latest update:rollback`.
- Don't set `EXPO_PUBLIC_API_URL` in your shell when you publish: it would be baked into the update and
  override the channel's server.

## Releasing to Google Play

Do these in order. Steps 1 and 2 block everything after them.

1. **Ship the backend to the live site first.** Production builds talk to `hisaab.techsangi.com.np`.
   Until that server has the mobile API (`/api/v1/changes`, mobile sign-in), a store build can't sign
   anyone in. Check with `curl -s -o /dev/null -w "%{http_code}" https://hisaab.techsangi.com.np/api/v1/changes`:
   anything but 404 means the mobile API is there.
2. **EAS setup** from "One-time setup" above, committed.
3. **Build the bundle:** `npx eas-cli@latest build --profile production --platform android`.
   The production profile makes an app bundle (`.aab`), and `autoIncrement` with `appVersionSource:
   remote` raises the version code on EAS each time, so the `versionCode` in `app.json` is not used.
   On the first build EAS offers to create the Android upload key and keep it on Expo's servers
   ([managed credentials](https://docs.expo.dev/app-signing/managed-credentials/)). Accept, then run
   `npx eas-cli@latest credentials --platform android` and download a backup of the keystore to somewhere
   safe outside this repository. Never commit it.
4. **Play Console:** create the app with package `np.com.techsangi.hisaab`, and fill in the listing,
   graphics and Data safety form from [`mobile/store/listing.md`](../mobile/store/listing.md). Leave Play App
   Signing on (the default), so Google holds the app signing key and the EAS key is only the upload key.
5. **A Google service account key for uploads**, set up as in Expo's
   [guide](https://expo.fyi/creating-google-service-account): enable the Google Play Android Developer
   API, invite the service account in Play Console under *Users and permissions*, and upload its JSON key
   to EAS (`npx eas-cli@latest credentials --platform android`, *Google Service Account*). Don't put the
   key file in this repository.
6. **Submit:** `npx eas-cli@latest submit --profile production --platform android --latest`. The
   `submit.production` profile in `eas.json` sends it to the **internal** testing track as a **draft**, so
   nothing reaches users until you roll it out in Play Console. Expo's docs say the first submission can go
   this way too; uploading the first `.aab` by hand in Play Console also works.
7. Test the internal release on real phones (sign in, a cash sale, a credit sale and its payment, offline
   sale, barcode scan, print), then promote it in Play Console.

After that, JavaScript-only fixes go out as updates on the `production` channel (see "Sending an update");
native changes need steps 3, 6 and 7 again.
