CREATE TABLE IF NOT EXISTS vendor_library_items (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('caption','product_copy','faq','policy','promotion','note')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
  content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 10000),
  tags TEXT NOT NULL DEFAULT '',
  archived_at TEXT,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES user(id),
  FOREIGN KEY (updated_by) REFERENCES user(id)
);
CREATE INDEX IF NOT EXISTS idx_vendor_library_items_vendor_type
  ON vendor_library_items(vendor_id, item_type, updated_at DESC) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_vendor_library_items_vendor_title
  ON vendor_library_items(vendor_id, title) WHERE archived_at IS NULL;
