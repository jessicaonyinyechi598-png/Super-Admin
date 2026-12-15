PRAGMA foreign_keys = ON;

-- NULL means stock is not tracked; zero means explicitly out of stock.
ALTER TABLE products ADD COLUMN stock_quantity INTEGER NULL CHECK (stock_quantity IS NULL OR stock_quantity >= 0);

-- Reject confirmation if any tracked product no longer has enough stock.
CREATE TRIGGER IF NOT EXISTS trg_order_confirm_requires_stock
BEFORE UPDATE OF order_status ON orders
WHEN OLD.order_status <> 'confirmed' AND NEW.order_status = 'confirmed'
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM order_items oi
    JOIN products p ON p.id=oi.product_id AND p.vendor_id=oi.vendor_id
    WHERE oi.vendor_id=NEW.vendor_id AND oi.order_id=NEW.id
      AND p.stock_quantity IS NOT NULL AND p.stock_quantity < oi.quantity
  ) THEN RAISE(ABORT, 'insufficient_stock') END;
END;

-- Deduct exactly once when an order is first confirmed.
CREATE TRIGGER IF NOT EXISTS trg_order_confirm_deduct_stock
AFTER UPDATE OF order_status ON orders
WHEN OLD.order_status <> 'confirmed' AND NEW.order_status = 'confirmed'
BEGIN
  UPDATE products SET stock_quantity=stock_quantity-(
    SELECT oi.quantity FROM order_items oi
    WHERE oi.vendor_id=NEW.vendor_id AND oi.order_id=NEW.id AND oi.product_id=products.id
  ), updated_at=NEW.updated_at
  WHERE vendor_id=NEW.vendor_id AND stock_quantity IS NOT NULL
    AND id IN (SELECT product_id FROM order_items WHERE vendor_id=NEW.vendor_id AND order_id=NEW.id AND product_id IS NOT NULL);
END;

-- Restore stock when a confirmed/processing order is cancelled.
CREATE TRIGGER IF NOT EXISTS trg_order_cancel_restore_stock
AFTER UPDATE OF order_status ON orders
WHEN OLD.order_status IN ('confirmed','processing') AND NEW.order_status='cancelled'
BEGIN
  UPDATE products SET stock_quantity=stock_quantity+(
    SELECT oi.quantity FROM order_items oi
    WHERE oi.vendor_id=NEW.vendor_id AND oi.order_id=NEW.id AND oi.product_id=products.id
  ), updated_at=NEW.updated_at
  WHERE vendor_id=NEW.vendor_id AND stock_quantity IS NOT NULL
    AND id IN (SELECT product_id FROM order_items WHERE vendor_id=NEW.vendor_id AND order_id=NEW.id AND product_id IS NOT NULL);
END;
