PRAGMA foreign_keys = ON;

ALTER TABLE storefront_domains ADD COLUMN cloudflare_custom_hostname_id TEXT;
ALTER TABLE storefront_domains ADD COLUMN cloudflare_hostname_status TEXT NOT NULL DEFAULT 'not_configured'
  CHECK (cloudflare_hostname_status IN ('not_configured', 'pending', 'active', 'failed', 'deleted'));
ALTER TABLE storefront_domains ADD COLUMN cloudflare_last_checked_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_storefront_domains_cf_hostname_id
  ON storefront_domains(cloudflare_custom_hostname_id) WHERE cloudflare_custom_hostname_id IS NOT NULL;
ALTER TABLE storefront_domains ADD COLUMN cloudflare_validation_json TEXT;
