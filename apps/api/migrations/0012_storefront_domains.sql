PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS storefront_domains (
  id TEXT PRIMARY KEY,
  storefront_id TEXT NOT NULL,
  vendor_id TEXT NOT NULL,
  hostname TEXT NOT NULL UNIQUE COLLATE NOCASE,
  domain_type TEXT NOT NULL DEFAULT 'custom' CHECK (domain_type IN ('platform_subdomain', 'custom')),
  verification_token TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'failed')),
  ssl_status TEXT NOT NULL DEFAULT 'not_configured' CHECK (ssl_status IN ('not_configured', 'pending', 'active', 'failed')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'suspended', 'removed')),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  verified_at TEXT,
  activated_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (storefront_id, vendor_id) REFERENCES storefronts(id, vendor_id) ON DELETE CASCADE,
  UNIQUE (id, vendor_id)
);

CREATE INDEX IF NOT EXISTS idx_storefront_domains_vendor ON storefront_domains(vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_storefront_domains_hostname ON storefront_domains(hostname, status, verification_status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_storefront_domains_primary
  ON storefront_domains(vendor_id) WHERE is_primary = 1 AND status = 'active';
