-- Subscriptions: prepaid plans (1 month or 1 year) paid through PayMongo Checkout, or granted by an admin.
-- The plans, their prices and which tools each one opens are in src/worker.js (PLANS) and src/tool-plans.json.

-- Each member's current plan. No row (or expires_at in the past) means the Free plan.
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id    TEXT PRIMARY KEY,
  plan       TEXT NOT NULL,              -- review_pass | professional | professional_plus
  expires_at INTEGER NOT NULL,           -- the plan ends at this time (ms)
  source     TEXT NOT NULL,              -- paymongo | admin
  updated_at INTEGER NOT NULL
);

-- Every purchase and every admin grant, newest first per member. A purchase starts 'pending' when the member goes to
-- PayMongo's checkout page and becomes 'paid' once PayMongo confirms it (webhook, or the check when they come back).
CREATE TABLE IF NOT EXISTS payments (
  id          TEXT PRIMARY KEY,          -- ours; sent to PayMongo as the reference number
  user_id     TEXT NOT NULL,
  plan        TEXT NOT NULL,
  period      TEXT NOT NULL,             -- month | year | days (admin grants)
  days        INTEGER NOT NULL DEFAULT 0,-- admin grants: how many days
  amount      INTEGER NOT NULL,          -- centavos (PHP 199.00 = 19900); 0 for admin grants
  status      TEXT NOT NULL,             -- pending | paid | granted | revoked
  checkout_id TEXT,                      -- PayMongo checkout session (cs_...)
  payment_id  TEXT,                      -- PayMongo payment (pay_...)
  method      TEXT NOT NULL DEFAULT '',  -- gcash, paymaya, card, qrph ... or admin
  livemode    INTEGER NOT NULL DEFAULT 0,
  note        TEXT NOT NULL DEFAULT '',
  granted_by  TEXT,
  created_at  INTEGER NOT NULL,
  paid_at     INTEGER,
  starts_at   INTEGER,                   -- the period this purchase or grant covers
  ends_at     INTEGER
);
CREATE INDEX IF NOT EXISTS payments_user ON payments(user_id, created_at);
CREATE INDEX IF NOT EXISTS payments_checkout ON payments(checkout_id);
CREATE INDEX IF NOT EXISTS payments_created ON payments(created_at);

-- Small settings the admin page sets (one row each): the PayMongo webhook's secret once the webhook is set up.
CREATE TABLE IF NOT EXISTS billing_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
