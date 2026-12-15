PRAGMA foreign_keys = ON;

-- A bespoke customer-facing website remains attached to the same storefront,
-- vendor, products, customers, orders and payment configuration.
CREATE TABLE IF NOT EXISTS storefront_integrations (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL UNIQUE REFERENCES vendors(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'standard' CHECK (mode IN ('standard','bespoke')),
  external_origin TEXT,
  status TEXT NOT NULL DEFAULT 'not_configured' CHECK (status IN ('not_configured','configured')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (external_origin IS NULL OR (length(external_origin) <= 255 AND substr(external_origin,1,8)='https://'))
);
CREATE INDEX IF NOT EXISTS idx_storefront_integrations_origin ON storefront_integrations(external_origin);

INSERT OR IGNORE INTO storefront_integrations (id,vendor_id,mode,status,created_at,updated_at)
SELECT 'integration_' || s.vendor_id, s.vendor_id, 'standard', 'not_configured', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM storefronts s;

CREATE TRIGGER IF NOT EXISTS trg_storefront_integration_default
AFTER INSERT ON storefronts
WHEN NOT EXISTS (SELECT 1 FROM storefront_integrations i WHERE i.vendor_id=NEW.vendor_id)
BEGIN
  INSERT INTO storefront_integrations (id,vendor_id,mode,status,created_at,updated_at)
  VALUES ('integration_' || NEW.vendor_id, NEW.vendor_id, 'standard', 'not_configured', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
END;
CREATE UNIQUE INDEX IF NOT EXISTS idx_storefront_integrations_unique_origin
  ON storefront_integrations(external_origin) WHERE external_origin IS NOT NULL;
