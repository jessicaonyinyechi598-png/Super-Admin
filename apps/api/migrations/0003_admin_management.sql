PRAGMA foreign_keys = ON;

-- Role changes are privileged administrative actions; retain an immutable history.
CREATE TABLE IF NOT EXISTS admin_role_history (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  previous_role TEXT NOT NULL CHECK (previous_role IN ('super_admin', 'admin', 'support')),
  new_role TEXT NOT NULL CHECK (new_role IN ('super_admin', 'admin', 'support')),
  changed_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_admin_role_history_user ON admin_role_history (admin_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_role_history_created ON admin_role_history (created_at DESC);
