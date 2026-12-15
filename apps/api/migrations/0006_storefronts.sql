PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS storefronts (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL UNIQUE REFERENCES vendors(id) ON DELETE CASCADE,
  slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'suspended')),
  template_key TEXT NOT NULL DEFAULT 'standard',
  theme_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (id, vendor_id)
);
CREATE INDEX IF NOT EXISTS idx_storefronts_status_slug ON storefronts(status, slug);

-- Backfill existing vendors with a stable, collision-resistant default storefront slug.
INSERT OR IGNORE INTO storefronts (id, vendor_id, slug, status, template_key, theme_json, created_at, updated_at)
SELECT lower(hex(randomblob(16))), v.id,
       trim(replace(replace(lower(coalesce(p.business_name, 'store')), ' ', '-'), '/', '-'), '-') || '-' || substr(replace(v.id, '-', ''), 1, 6),
       'draft', 'standard', '{}', v.created_at, v.updated_at
FROM vendors v LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
WHERE v.archived_at IS NULL;
