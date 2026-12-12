# InhinyeroPH Android app (Phases 2 and 3 of the mobile plan)

A [Capacitor](https://capacitorjs.com) app that opens **https://inhinyeroph.com** full screen. The site's own code runs
inside it, so every site deploy updates the app at once; only changes in this folder need a new app upload to Google Play.

- App ID: `com.inhinyeroph.app` (permanent once the first version is on Google Play; change it in
  `capacitor.config.json` and `android/app/build.gradle` before then if you want a different one).
- `capacitor.config.json`: the site address, the pages allowed inside the app (inhinyeroph.com and www), the
  `InhinyeroPHApp/1` user-agent mark, splash screen and status bar. Other sites open in the phone's browser.
- `www/offline.html`: shown when the site cannot be reached; Try again opens the site again.
- `assets/`: icon and splash sources; `npm.cmd run assets` makes every Android size from them.
- `android/app/src/main/AndroidManifest.xml`: links to inhinyeroph.com open in the app; microphone permission for
  voice messages.
- `android/app/src/main/java/com/inhinyeroph/app/MainActivity.java`: downloads (see below).
- Site side, `build/static/app.js`: inside the app there are no install offers; the phone's Back button closes an open
  window, Messages, Alerts or a header menu first, then goes back a page, and on the first page puts the app in the
  background; a tapped inhinyeroph.com link opens that page.

## One-time setup on this PC

1. Install **Android Studio** (it includes Java and the Android SDK):

   ```powershell
   winget install --id Google.AndroidStudio -e
   ```

2. Open Android Studio once and finish its setup wizard (it downloads the SDK).
3. In this folder: `npm.cmd install`.

## Build and try it

```powershell
npm.cmd run sync
npm.cmd run open
```

`open` starts Android Studio with the project. Plug in an Android phone with USB debugging on (or start an emulator)
and press Run. For a test file to install by hand: **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.

## Release to Google Play (Phase 3)

Store texts, form answers and the screenshot list: [play-store.md](play-store.md).

1. **Google Play developer account** (one-time US$25) at https://play.google.com/console. A new *personal* account
   must run a closed test with at least 12 testers for 14 days before it can publish to everyone; an *organization*
   account (needs a D-U-N-S number) skips that.
2. **Upload key** (once, and keep it forever: a lost key needs a reset request to Google). Android Studio →
   **Build → Generate Signed App Bundle / APK → Android App Bundle → Create new…**. Save the `.jks` *outside* this
   repository (for example `E:\keys\inhinyeroph-upload.jks`), alias `upload`, validity 25+ years, and both passwords
   in a password manager. Then copy `android/keystore.properties.example` to `android/keystore.properties` and fill it
   in; `.gitignore` keeps both out of git.
3. **Firebase for app alerts** (web push does not work inside the app):
   - https://console.firebase.google.com → Add project (Analytics not needed) → Add app → Android, package
     `com.inhinyeroph.app` → download `google-services.json` into `android/app/` (kept out of git).
   - Project settings → Service accounts → **Generate new private key**. Store the JSON file as a Worker secret, from
     `dist/`: `Get-Content <file>.json -Raw | npx.cmd wrangler secret put FCM_SERVICE_ACCOUNT`, then delete the file.
   - Apply migration `0037_fcm_tokens.sql` (`npx.cmd wrangler d1 migrations apply inhinyeroph-db --remote`) and deploy
     the site. In the app, the bell in Connect then asks for notification permission and turns alerts on.
4. **Build the bundle**: raise `versionCode` in `android/app/build.gradle` for every upload, then in this folder
   `npm.cmd run bundle` (or Android Studio → Build → Generate Signed App Bundle). The file is
   `android/app/build/outputs/bundle/release/app-release.aab`.
5. **Play Console**: create the app, fill in the store listing and the App content forms (answers in play-store.md),
   upload the `.aab` to a testing track, and keep **Play App Signing** on (Google holds the final signing key).
6. **Verified links**: Play Console → Test and release → App integrity → App signing shows two SHA-256 fingerprints
   (app signing key and upload key). Put both, comma-separated, in `ANDROID_CERT_SHA256` in `dist/wrangler.jsonc` and
   deploy; https://inhinyeroph.com/.well-known/assetlinks.json then lists the app and inhinyeroph.com links open in it
   without asking.

Most changes need no new upload: the app shows the live site, so a site deploy updates it. Upload a new version only
after changing this folder (plugins, icons, Android settings).

## App alerts

Connect's bell inside the app registers the phone with Firebase Cloud Messaging (`@capacitor/push-notifications`)
and saves its token at `/api/push/app` (`fcm_tokens`, migration 0037). The Worker sends every alert that web push gets
to these tokens too (`sendFcm` in `dist/src/worker.js`, secret `FCM_SERVICE_ACCOUNT`). Android shows the alert while the
app is closed, with the status-bar icon `android/app/src/main/res/drawable/ic_stat_iph.xml` on the "alerts" channel;
while the app is open the site's own card and chime show instead. Tapping an alert opens the message or post.
Signing out or turning the bell off removes the token.

## Continue with Google in the app

Google does not allow its sign-in page inside apps ("disallowed_useragent"), so the app signs in through the phone's
browser (`build/static/google.html`, `googleSignIn` / `googleAppExchange` in `dist/src/worker.js`, migration 0036):

1. In the app, `/google` keeps a secret verifier and opens `/google?app=<sha256 of it>` in a browser tab
   (`@capacitor/browser`).
2. There the member signs in with Google as usual. The server answers with a one-time code (3 minutes, single use)
   instead of a browser session, and the page sends it back with an `intent://` link only this app can open
   (`com.inhinyeroph.app://google?code=…`, intent filter in `AndroidManifest.xml`).
3. Back in the app, `/google` trades the code and the verifier for the app's own session. Another app that catches
   the link cannot use the code without the verifier.

Nothing to set up in Google Cloud: the browser uses the site's existing web sign-in.

## Downloads in the app

`MainActivity.allowDownloads` hands files from Connect (PDF, Office, DWG, APK…) to Android's download manager with
the member's session, since the WebView ignores downloads on its own. Android 10 and newer save to Downloads;
Android 8 and 9 save to the app's own download folder. Both show a download notification to open the file.
