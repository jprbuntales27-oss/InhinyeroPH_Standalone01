# InhinyeroPH Android app (Phase 2 of the mobile plan)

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

## Release to Google Play (later steps)

1. **Upload key**: Android Studio → **Build → Generate Signed App Bundle / APK** → create a new key store. Store
   the `.jks` file and both passwords somewhere safe (a password manager); `.gitignore` keeps them out of git. With
   Play App Signing, Google holds the final signing key and this one only uploads.
2. **Verified links**: Play Console → Setup → App signing shows the app's SHA-256 certificate fingerprint. Put it in
   `https://inhinyeroph.com/.well-known/assetlinks.json` so inhinyeroph.com links open in the app without asking.
3. **Google Play developer account** (one-time US$25) and the store listing: icon, screenshots, short and full
   description, privacy policy link (`https://inhinyeroph.com/privacy`), content rating, data safety form.
4. **Native push alerts** (Firebase Cloud Messaging): web push does not work inside an Android app, so alerts need
   a Firebase project (`google-services.json`, kept out of git) and a small addition to the Worker.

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
