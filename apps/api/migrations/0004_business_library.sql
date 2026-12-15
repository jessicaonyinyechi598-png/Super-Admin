PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS product_categories (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  updated_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (vendor_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_categories_vendor_name
  ON product_categories(vendor_id, name COLLATE NOCASE) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_product_categories_vendor_sort
  ON product_categories(vendor_id, archived_at, sort_order, name);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  category_id TEXT,
  name TEXT NOT NULL,
  description TEXT,
  sku TEXT,
  price_minor INTEGER CHECK (price_minor IS NULL OR price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (length(currency) = 3),
  availability TEXT NOT NULL DEFAULT 'available'
    CHECK (availability IN ('available', 'sold_out', 'preorder', 'unavailable')),
  archived_at TEXT,
  created_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  updated_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (vendor_id, id),
  FOREIGN KEY (vendor_id, category_id) REFERENCES product_categories(vendor_id, id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS idx_products_vendor_created ON products(vendor_id, archived_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_vendor_category ON products(vendor_id, category_id, archived_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_vendor_sku
  ON products(vendor_id, sku COLLATE NOCASE) WHERE sku IS NOT NULL AND archived_at IS NULL;

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  original_filename TEXT,
  alt_text TEXT,
  uploaded_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  archived_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (vendor_id, id),
  UNIQUE (vendor_id, storage_key)
);
CREATE INDEX IF NOT EXISTS idx_media_assets_vendor_created ON media_assets(vendor_id, archived_at, created_at DESC);

CREATE TABLE IF NOT EXISTS product_media (
  vendor_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  created_at TEXT NOT NULL,
  PRIMARY KEY (vendor_id, product_id, media_id),
  FOREIGN KEY (vendor_id, product_id) REFERENCES products(vendor_id, id) ON DELETE CASCADE,
  FOREIGN KEY (vendor_id, media_id) REFERENCES media_assets(vendor_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_product_media_vendor_product ON product_media(vendor_id, product_id, sort_order);
