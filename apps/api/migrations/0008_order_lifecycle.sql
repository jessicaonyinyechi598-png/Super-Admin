PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('created','order_status_changed','payment_status_changed')),
  previous_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(vendor_id,order_id) REFERENCES orders(vendor_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_order_events_vendor_order ON order_events(vendor_id,order_id,created_at);

CREATE TRIGGER IF NOT EXISTS trg_orders_event_created
AFTER INSERT ON orders
BEGIN
  INSERT INTO order_events (id,vendor_id,order_id,event_type,previous_value,new_value,created_at)
  VALUES (lower(hex(randomblob(16))),NEW.vendor_id,NEW.id,'created',NULL,NEW.order_status,NEW.created_at);
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_event_status
AFTER UPDATE OF order_status ON orders
WHEN OLD.order_status <> NEW.order_status
BEGIN
  INSERT INTO order_events (id,vendor_id,order_id,event_type,previous_value,new_value,created_at)
  VALUES (lower(hex(randomblob(16))),NEW.vendor_id,NEW.id,'order_status_changed',OLD.order_status,NEW.order_status,NEW.updated_at);
END;

CREATE TRIGGER IF NOT EXISTS trg_orders_event_payment
AFTER UPDATE OF payment_status ON orders
WHEN OLD.payment_status <> NEW.payment_status
BEGIN
  INSERT INTO order_events (id,vendor_id,order_id,event_type,previous_value,new_value,created_at)
  VALUES (lower(hex(randomblob(16))),NEW.vendor_id,NEW.id,'payment_status_changed',OLD.payment_status,NEW.payment_status,NEW.updated_at);
END;
