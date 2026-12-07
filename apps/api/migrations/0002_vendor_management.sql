PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  owner_name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  phone TEXT,
  whatsapp TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'awaiting_information', 'active', 'suspended', 'rejected')),
  source TEXT NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'self', 'import')),
  archived_at TEXT,
  archived_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  archive_reason TEXT,
  created_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  updated_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_vendors_email_unique ON vendors (email);
CREATE INDEX IF NOT EXISTS idx_vendors_status_archived ON vendors (status, archived_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendors_archived_at ON vendors (archived_at);

CREATE TABLE IF NOT EXISTS vendor_profiles (
  vendor_id TEXT PRIMARY KEY REFERENCES vendors(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  category TEXT,
  instagram TEXT,
  location TEXT,
  extra_fields_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendor_profiles_business_name ON vendor_profiles (business_name);

CREATE TABLE IF NOT EXISTS vendor_status_history (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  from_status TEXT CHECK (from_status IN ('pending', 'awaiting_information', 'active', 'suspended', 'rejected')),
  to_status TEXT NOT NULL CHECK (to_status IN ('pending', 'awaiting_information', 'active', 'suspended', 'rejected')),
  reason TEXT,
  changed_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendor_status_history_vendor ON vendor_status_history (vendor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vendor_memberships (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL DEFAULT 'owner'
    CHECK (member_role IN ('owner', 'manager', 'staff')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  invited_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (vendor_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_vendor_memberships_vendor ON vendor_memberships (vendor_id);
CREATE INDEX IF NOT EXISTS idx_vendor_memberships_user ON vendor_memberships (user_id);

CREATE TABLE IF NOT EXISTS vendor_internal_notes (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES user(id) ON DELETE RESTRICT,
  body TEXT NOT NULL,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendor_internal_notes_vendor ON vendor_internal_notes (vendor_id, created_at DESC);

CREATE TABLE IF NOT EXISTS vendor_activity_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES user(id) ON DELETE SET NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  vendor_id TEXT REFERENCES vendors(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_vendor_activity_logs_vendor ON vendor_activity_logs (vendor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vendor_activity_logs_created ON vendor_activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_vendor_internal_notes_active ON vendor_internal_notes (vendor_id, deleted_at, created_at DESC);
