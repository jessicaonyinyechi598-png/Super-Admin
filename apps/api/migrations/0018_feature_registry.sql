PRAGMA foreign_keys = ON;

-- Phase 16: centralized feature registry and per-vendor entitlements.
--
-- Effective entitlement for a vendor feature is resolved by the API (apps/api/src/entitlements.ts):
--   1. vendor_feature_overrides (Super Admin, per vendor)   -> source "override"
--   2. plan_features of the vendor's active subscription     -> source "plan"
--   3. feature_registry.default_value_json                   -> source "default"
-- Core features are always on. Features whose registry status is 'planned' (module not shipped yet)
-- can be entitled in advance but are never effective. A feature is also off while any feature it
-- depends on is off. New modules are added by a versioned migration that inserts registry rows;
-- no code upload is involved.

CREATE TABLE IF NOT EXISTS feature_registry (
  key TEXT PRIMARY KEY CHECK (length(key) BETWEEN 2 AND 60 AND key NOT GLOB '*[^a-z0-9._]*'),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('core','catalogue','selling','storefront','insight','content','capacity')),
  kind TEXT NOT NULL CHECK (kind IN ('boolean','limit')),
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','beta','planned','deprecated')),
  is_core INTEGER NOT NULL DEFAULT 0 CHECK (is_core IN (0,1)),
  default_value_json TEXT NOT NULL,
  min_member_role TEXT NOT NULL DEFAULT 'staff' CHECK (min_member_role IN ('staff','manager','owner')),
  module_version TEXT NOT NULL DEFAULT '1.0.0',
  -- 1 when the API actually enforces this entitlement today; 0 when it is recorded but not yet enforced.
  enforced INTEGER NOT NULL DEFAULT 1 CHECK (enforced IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_dependencies (
  feature_key TEXT NOT NULL REFERENCES feature_registry(key) ON DELETE CASCADE,
  requires_key TEXT NOT NULL REFERENCES feature_registry(key) ON DELETE CASCADE,
  PRIMARY KEY (feature_key, requires_key),
  CHECK (feature_key <> requires_key)
);

CREATE TABLE IF NOT EXISTS vendor_feature_overrides (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL REFERENCES feature_registry(key) ON DELETE CASCADE,
  value_json TEXT NOT NULL,
  reason TEXT,
  set_by TEXT REFERENCES user(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (vendor_id, feature_key)
);
CREATE INDEX IF NOT EXISTS idx_vendor_feature_overrides_vendor ON vendor_feature_overrides(vendor_id);

INSERT OR IGNORE INTO feature_registry
  (key,name,description,category,kind,status,is_core,default_value_json,min_member_role,module_version,enforced,sort_order,created_at,updated_at) VALUES
 ('dashboard','Dashboard','Vendor Portal overview and getting-started summary.','core','boolean','available',1,'true','staff','1.0.0',1,10,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('business_profile','Business profile','Business details, contact information and WhatsApp number.','core','boolean','available',1,'true','staff','1.0.0',1,20,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('products','Products and media','Product catalogue, categories, images and video.','catalogue','boolean','available',0,'true','staff','1.0.0',1,30,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('products.limit','Product limit','Maximum number of active products. -1 means unlimited.','capacity','limit','available',0,'50','staff','1.0.0',1,31,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('media.storage_mb','Media storage (MB)','Total image and video storage. -1 means unlimited.','capacity','limit','available',0,'500','staff','1.0.0',1,32,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('orders','Order management','View and manage orders, payment state and fulfilment.','selling','boolean','available',0,'true','staff','1.0.0',1,40,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('orders.whatsapp','WhatsApp ordering','Customers prepare an order and continue it in the vendor WhatsApp.','selling','boolean','available',0,'true','staff','1.0.0',1,41,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('orders.web_checkout','Website checkout and online payments','Website checkout and Paystack payment settings.','selling','boolean','available',0,'false','staff','1.0.0',1,42,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('customers','Customer management','Customer directory, order history and private notes.','selling','boolean','available',0,'true','staff','1.0.0',1,50,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('storefront.standard','Standard storefront','The platform-hosted storefront.','storefront','boolean','available',0,'true','staff','1.0.0',1,60,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('storefront.bespoke','Custom website integration','Connect a custom-designed storefront through the shared API.','storefront','boolean','available',0,'true','staff','1.0.0',1,61,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('domains.custom','Custom domains','Attach the vendor own domain to the storefront.','storefront','boolean','available',0,'true','staff','1.0.0',1,62,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('analytics.basic','Sales analytics','Orders, revenue, channels and top products from recorded orders.','insight','boolean','available',0,'true','staff','1.0.0',1,70,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('analytics.advanced','Advanced analytics','Storefront traffic, product views and conversion. Needs event collection that is not built yet.','insight','boolean','planned',0,'false','staff','0.0.0',0,71,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('reviews','Customer reviews','Product reviews collected on the storefront. Module not built yet.','content','boolean','planned',0,'false','staff','0.0.0',0,80,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('business_library','Business Library','Reusable captions, FAQs, policies and notes.','content','boolean','available',0,'true','staff','1.0.0',1,81,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('staff.accounts','Staff accounts','Number of staff accounts. Staff management is not built yet, so this is recorded only.','capacity','limit','planned',0,'1','staff','0.0.0',0,90,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);

INSERT OR IGNORE INTO feature_dependencies (feature_key,requires_key) VALUES
 ('products.limit','products'),
 ('media.storage_mb','products'),
 ('orders','products'),
 ('orders.whatsapp','orders'),
 ('orders.web_checkout','orders'),
 ('customers','orders'),
 ('storefront.standard','products'),
 ('storefront.bespoke','products'),
 ('analytics.basic','orders'),
 ('analytics.advanced','analytics.basic'),
 ('reviews','orders');

-- Web checkout was never enforced before this migration, although the Basic plan lists it as off.
-- Vendors that already have online payments configured or web orders keep it through an explicit,
-- visible override rather than silently losing it. Super Admin can remove the override.
INSERT OR IGNORE INTO vendor_feature_overrides (id,vendor_id,feature_key,value_json,reason,set_by,created_at,updated_at)
SELECT 'grandfather_web_' || v.id, v.id, 'orders.web_checkout', 'true',
       'Grandfathered: web checkout or online payments were already in use before entitlements were enforced.',
       NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM vendors v
WHERE EXISTS (SELECT 1 FROM vendor_payment_settings p WHERE p.vendor_id = v.id)
   OR EXISTS (SELECT 1 FROM orders o WHERE o.vendor_id = v.id AND o.ordering_channel = 'web');
