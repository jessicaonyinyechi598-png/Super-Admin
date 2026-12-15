PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(vendor_id,id)
);
CREATE INDEX IF NOT EXISTS idx_customers_vendor_created ON customers(vendor_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_vendor_phone_unique ON customers(vendor_id,phone) WHERE phone IS NOT NULL;

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  customer_id TEXT,
  order_number TEXT NOT NULL,
  ordering_channel TEXT NOT NULL CHECK(ordering_channel IN ('whatsapp','web')),
  order_status TEXT NOT NULL DEFAULT 'pending' CHECK(order_status IN ('pending','confirmed','processing','completed','cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','paid','failed','refunded','offline')),
  customer_name TEXT NOT NULL,
  customer_email TEXT,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT,
  customer_note TEXT,
  currency TEXT NOT NULL,
  subtotal_minor INTEGER NOT NULL CHECK(subtotal_minor >= 0),
  total_minor INTEGER NOT NULL CHECK(total_minor >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(vendor_id,id),
  UNIQUE(vendor_id,order_number),
  FOREIGN KEY(vendor_id,customer_id) REFERENCES customers(vendor_id,id)
);
CREATE INDEX IF NOT EXISTS idx_orders_vendor_created ON orders(vendor_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_vendor_status ON orders(vendor_id,order_status,payment_status);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  product_id TEXT,
  product_name TEXT NOT NULL,
  product_sku TEXT,
  unit_price_minor INTEGER NOT NULL CHECK(unit_price_minor >= 0),
  quantity INTEGER NOT NULL CHECK(quantity > 0),
  line_total_minor INTEGER NOT NULL CHECK(line_total_minor >= 0),
  created_at TEXT NOT NULL,
  FOREIGN KEY(vendor_id,order_id) REFERENCES orders(vendor_id,id) ON DELETE CASCADE,
  FOREIGN KEY(vendor_id,product_id) REFERENCES products(vendor_id,id)
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(vendor_id,order_id);
