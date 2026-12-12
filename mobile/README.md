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

## Known gap: Continue with Google

Google does not allow its sign-in page inside apps (error "disallowed_useragent"). Until the app has native Google
sign-in, members who registered with Google cannot log in inside the app; username and password log-in works.
