PRAGMA foreign_keys = ON;

-- Platform-controlled onboarding switches. Public registration remains OFF until enabled.
CREATE TABLE IF NOT EXISTS platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL
);
INSERT OR IGNORE INTO platform_settings (key, value, updated_by, updated_at)
VALUES ('vendor_public_registration_enabled', 'false', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
INSERT OR IGNORE INTO platform_settings (key, value, updated_by, updated_at)
VALUES ('vendor_application_approval_required', 'true', NULL, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

CREATE TABLE IF NOT EXISTS vendor_applications (
  id TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT,
  whatsapp TEXT,
  business_name TEXT NOT NULL,
  category TEXT,
  instagram TEXT,
  location TEXT,
  message TEXT,
  source TEXT NOT NULL CHECK (source IN ('public', 'invitation')),
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'approved', 'rejected', 'withdrawn')),
  reviewed_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  reviewed_at TEXT,
  review_note TEXT,
  converted_vendor_id TEXT REFERENCES vendors(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vendor_applications_status_created
  ON vendor_applications(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_applications_email
  ON vendor_applications(email, created_at DESC);

CREATE TABLE IF NOT EXISTS vendor_invitations (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  token_hash TEXT NOT NULL UNIQUE,
  vendor_id TEXT REFERENCES vendors(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  expires_at TEXT NOT NULL,
  accepted_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vendor_invitations_email
  ON vendor_invitations(email, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_invitations_vendor
  ON vendor_invitations(vendor_id);
