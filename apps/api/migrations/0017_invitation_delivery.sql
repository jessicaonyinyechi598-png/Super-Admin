PRAGMA foreign_keys = ON;

-- Additive only. Records how each vendor invitation was delivered so Super Admin can
-- tell "email sent" apart from "link generated but not delivered".
ALTER TABLE vendor_invitations ADD COLUMN sent_at TEXT;
ALTER TABLE vendor_invitations ADD COLUMN delivery_method TEXT
  CHECK (delivery_method IS NULL OR delivery_method IN ('email', 'manual_link'));
ALTER TABLE vendor_invitations ADD COLUMN send_error TEXT;

CREATE INDEX IF NOT EXISTS idx_vendor_invitations_vendor_created
  ON vendor_invitations(vendor_id, created_at DESC);
