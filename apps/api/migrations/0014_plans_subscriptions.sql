PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  billing_interval TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly','yearly','lifetime')),
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (length(currency)=3),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_features (
  id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  feature_value_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(plan_id, feature_key)
);
CREATE INDEX IF NOT EXISTS idx_plan_features_plan ON plan_features(plan_id);

CREATE TABLE IF NOT EXISTS vendor_subscriptions (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('trialing','active','past_due','cancelled','expired')),
  billing_interval TEXT NOT NULL CHECK (billing_interval IN ('monthly','yearly','lifetime')),
  currency TEXT NOT NULL DEFAULT 'NGN',
  amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (amount_minor >= 0),
  starts_at TEXT NOT NULL,
  current_period_start TEXT NOT NULL,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0,1)),
  cancelled_at TEXT,
  created_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vendor_subscriptions_vendor ON vendor_subscriptions(vendor_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vendor_subscription_current ON vendor_subscriptions(vendor_id)
  WHERE status IN ('trialing','active','past_due');

CREATE TABLE IF NOT EXISTS subscription_events (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES vendor_subscriptions(id) ON DELETE CASCADE,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_vendor ON subscription_events(vendor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  period_start TEXT NOT NULL,
  period_end TEXT,
  recorded_at TEXT NOT NULL,
  UNIQUE(vendor_id, feature_key, period_start)
);
CREATE INDEX IF NOT EXISTS idx_usage_records_vendor ON usage_records(vendor_id, feature_key, period_start DESC);

-- Seed editable plan definitions. Paid plan prices intentionally remain NULL until pricing is validated.
INSERT OR IGNORE INTO plans (id,code,name,description,billing_interval,price_minor,currency,is_active,sort_order,created_at,updated_at)
VALUES
 ('plan_basic','basic','Basic','Core vendor workspace and standard storefront','monthly',0,'NGN',1,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('plan_growth','growth','Growth','More selling tools and expanded business capacity','monthly',NULL,'NGN',1,2,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('plan_premium','premium','Premium','Advanced business tools and team capabilities','monthly',NULL,'NGN',1,3,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO plan_features (id,plan_id,feature_key,feature_value_json,created_at,updated_at) VALUES
 ('bf1','plan_basic','storefront.standard','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('bf2','plan_basic','orders.whatsapp','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('bf3','plan_basic','orders.web_checkout','false',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('bf4','plan_basic','products.limit','50',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('bf5','plan_basic','media.storage_mb','500',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('bf6','plan_basic','staff.accounts','1',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('bf7','plan_basic','analytics.advanced','false',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf1','plan_growth','storefront.standard','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf2','plan_growth','orders.whatsapp','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf3','plan_growth','orders.web_checkout','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf4','plan_growth','products.limit','500',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf5','plan_growth','media.storage_mb','5000',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf6','plan_growth','staff.accounts','3',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('gf7','plan_growth','analytics.advanced','false',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf1','plan_premium','storefront.standard','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf2','plan_premium','orders.whatsapp','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf3','plan_premium','orders.web_checkout','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf4','plan_premium','products.limit','-1',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf5','plan_premium','media.storage_mb','20000',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf6','plan_premium','staff.accounts','10',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('pf7','plan_premium','analytics.advanced','true',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);

-- Existing vendors start on the free Basic plan. This does not collect payment or activate a storefront.
INSERT INTO vendor_subscriptions (id,vendor_id,plan_id,status,billing_interval,currency,amount_minor,starts_at,current_period_start,created_at,updated_at)
SELECT 'sub_basic_' || v.id, v.id, 'plan_basic', 'active', 'monthly', 'NGN', 0, COALESCE(v.created_at,CURRENT_TIMESTAMP), COALESCE(v.created_at,CURRENT_TIMESTAMP), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM vendors v
WHERE NOT EXISTS (SELECT 1 FROM vendor_subscriptions s WHERE s.vendor_id=v.id AND s.status IN ('trialing','active','past_due'));

CREATE TRIGGER IF NOT EXISTS trg_vendor_default_basic_subscription
AFTER INSERT ON vendors
WHEN NOT EXISTS (
  SELECT 1 FROM vendor_subscriptions s WHERE s.vendor_id=NEW.id AND s.status IN ('trialing','active','past_due')
)
BEGIN
  INSERT INTO vendor_subscriptions (id,vendor_id,plan_id,status,billing_interval,currency,amount_minor,starts_at,current_period_start,created_at,updated_at)
  VALUES ('sub_basic_' || NEW.id, NEW.id, 'plan_basic', 'active', 'monthly', 'NGN', 0, NEW.created_at, NEW.created_at, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
END;
