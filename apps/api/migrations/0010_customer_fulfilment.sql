PRAGMA foreign_keys = ON;

ALTER TABLE customers ADD COLUMN internal_notes TEXT;
ALTER TABLE orders ADD COLUMN fulfillment_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (fulfillment_status IN ('pending','preparing','ready','dispatched','delivered','pickup_ready','collected','cancelled'));
ALTER TABLE orders ADD COLUMN delivery_method TEXT NOT NULL DEFAULT 'delivery'
  CHECK (delivery_method IN ('delivery','pickup'));
ALTER TABLE orders ADD COLUMN delivery_fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (delivery_fee_minor >= 0);
ALTER TABLE orders ADD COLUMN shipping_provider TEXT;
ALTER TABLE orders ADD COLUMN tracking_reference TEXT;
ALTER TABLE orders ADD COLUMN fulfillment_note TEXT;
ALTER TABLE orders ADD COLUMN dispatched_at TEXT;
ALTER TABLE orders ADD COLUMN delivered_at TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_vendor_fulfillment ON orders(vendor_id, fulfillment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_vendor_customer ON orders(vendor_id, customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS fulfillment_events (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('status_changed','details_updated')),
  previous_value TEXT,
  new_value TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(vendor_id,order_id) REFERENCES orders(vendor_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_fulfillment_events_order ON fulfillment_events(vendor_id,order_id,created_at);

CREATE TRIGGER IF NOT EXISTS trg_order_fulfillment_event
AFTER UPDATE OF fulfillment_status ON orders
WHEN OLD.fulfillment_status <> NEW.fulfillment_status
BEGIN
  INSERT INTO fulfillment_events(id,vendor_id,order_id,event_type,previous_value,new_value,created_at)
  VALUES(lower(hex(randomblob(16))),NEW.vendor_id,NEW.id,'status_changed',OLD.fulfillment_status,NEW.fulfillment_status,NEW.updated_at);
END;
