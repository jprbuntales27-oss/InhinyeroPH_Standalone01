-- Accounts, sessions and sign-in throttling for InhinyeroPH.
CREATE TABLE users (
  id            TEXT PRIMARY KEY,              -- UUID, also the member id shown to pages
  username      TEXT NOT NULL UNIQUE,          -- lowercase, 3-20 chars [a-z0-9_]
  email         TEXT NOT NULL UNIQUE,          -- lowercase
  password_hash TEXT,                          -- pbkdf2$<iterations>$<salt b64>$<hash b64>; NULL = Google-only
  google_sub    TEXT UNIQUE,                   -- Google account id once linked
  role          TEXT NOT NULL DEFAULT 'member',-- member | admin
  status        TEXT NOT NULL DEFAULT 'active',-- active | disabled
  must_change_password INTEGER NOT NULL DEFAULT 0,
  profile       TEXT NOT NULL DEFAULT '{}',    -- JSON profile as edited on the Members page
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                 -- SHA-256 of the cookie value; the raw token is never stored
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE auth_attempts (
  bucket TEXT NOT NULL,                        -- e.g. login-ip:<ip>, login-id:<username>, register-ip:<ip>
  ts     INTEGER NOT NULL
);
CREATE INDEX auth_attempts_bucket ON auth_attempts(bucket, ts);
