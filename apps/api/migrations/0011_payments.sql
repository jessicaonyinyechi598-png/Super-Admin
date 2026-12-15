PRAGMA foreign_keys = ON;

ALTER TABLE orders ADD COLUMN payment_token_hash TEXT;

CREATE TABLE IF NOT EXISTS vendor_payment_settings (
  vendor_id TEXT PRIMARY KEY REFERENCES vendors(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'paystack' CHECK(provider='paystack'),
  secret_key_ciphertext TEXT NOT NULL,
  webhook_secret_ciphertext TEXT,
  mode TEXT NOT NULL CHECK(mode IN ('test','live')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'paystack' CHECK(provider='paystack'),
  reference TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'initialized' CHECK(status IN ('initialized','pending','success','failed','abandoned')),
  authorization_url TEXT,
  provider_transaction_id TEXT,
  paid_at TEXT,
  provider_response_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(vendor_id,order_id) REFERENCES orders(vendor_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order ON payment_transactions(vendor_id,order_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_reference ON payment_transactions(reference);
