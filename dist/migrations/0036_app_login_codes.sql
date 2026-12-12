-- Google sign-in for the Android app (mobile/). Google refuses its sign-in page inside apps, so the app opens
-- /google in the phone's browser. After Google sign-in there, the server stores a one-time code here instead of
-- starting a browser session; the browser hands the code to the app (com.inhinyeroph.app://google?code=…), and the
-- app trades it for its own session at POST /api/auth/google/app. The app sent sha256(verifier) as the challenge
-- when it opened the browser and must show the verifier to trade the code, so another app that catches the link
-- cannot use it. Codes last 3 minutes and work once.
CREATE TABLE IF NOT EXISTS app_login_codes (
  code_hash  TEXT PRIMARY KEY,   -- sha256 (hex) of the code; the code itself is never stored
  challenge  TEXT NOT NULL,      -- base64url sha256 of the app's verifier
  user_id    TEXT NOT NULL,
  created    INTEGER NOT NULL DEFAULT 0,   -- 1: the Google sign-in made a new account (the app opens the profile)
  expires_at INTEGER NOT NULL
);
