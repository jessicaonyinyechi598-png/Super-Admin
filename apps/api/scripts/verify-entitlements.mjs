// Phase 16 verification: feature registry + entitlement resolution against the REAL migrations and the
// REAL apps/api/src/entitlements.ts, through a small D1-compatible adapter over node:sqlite.
// Run: node --experimental-strip-types --no-warnings scripts/verify-entitlements.mjs   (Node 22.6+)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEntitlements, computeEntitlements } from '../src/entitlements.ts';
import { FEATURE_KEYS } from '../../../packages/shared/src/index.ts';

const API = fileURLToPath(new URL('..', import.meta.url));
const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON');
db.exec(`CREATE TABLE user(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,emailVerified INTEGER NOT NULL DEFAULT 0,image TEXT,createdAt TEXT,updatedAt TEXT,role TEXT DEFAULT 'support',twoFactorEnabled INTEGER);`);
const files = fs.readdirSync(`${API}/migrations`).filter(f => f.endsWith('.sql')).sort();
const apply = f => db.exec(fs.readFileSync(`${API}/migrations/${f}`, 'utf8'));
const run = (sql, ...a) => db.prepare(sql).run(...a);
const one = (sql, ...a) => db.prepare(sql).get(...a);
const now = () => new Date().toISOString(); const id = () => crypto.randomUUID();

// Minimal D1 adapter (prepare/bind/first/all/run/batch) so the production loader runs unchanged.
const d1 = { prepare(sql) { let args = []; const st = { bind(...a) { args = a; return st; },
  async first() { return db.prepare(sql).get(...args) ?? null; }, async all() { return { results: db.prepare(sql).all(...args) }; },
  async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; } }; return st; },
  async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.all()); return out; } };

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, detail); } };
const throws = fn => { try { fn(); return null; } catch (e) { return String(e.message || e); } };

// --- Pre-0018 state: a vendor already using web checkout must be grandfathered by the migration.
for (const f of files.filter(f => f < '0018')) apply(f);
const mkVendor = (name) => { const v = id(), ts = now();
  run(`INSERT INTO vendors(id,owner_name,email,whatsapp,status,source,created_at,updated_at) VALUES(?,?,?,?,'active','manual',?,?)`, v, name, name + '@x.com', '+234', ts, ts);
  run(`INSERT INTO vendor_profiles(vendor_id,business_name,category,location,extra_fields_json,created_at,updated_at) VALUES(?,?,?,?,'{}',?,?)`, v, name, 'Wigs', 'Lagos', ts, ts); return v; };
const OLD = mkVendor('old-web-user'); const OLDQUIET = mkVendor('old-whatsapp-only');
run(`INSERT INTO vendor_payment_settings(vendor_id,provider,secret_key_ciphertext,mode,enabled,created_at,updated_at) VALUES(?,'paystack','x','test',1,?,?)`, OLD, now(), now());
apply('0018_feature_registry.sql');
check('0018 applies on top of 0001-0017', true);
check('migration is idempotent (re-run does not error or duplicate)', throws(() => apply('0018_feature_registry.sql')) === null && one('SELECT COUNT(*) n FROM feature_registry').n === FEATURE_KEYS.length);
const reg = db.prepare('SELECT key FROM feature_registry').all().map(r => r.key).sort();
check('shared FEATURE_KEYS matches migrated registry exactly', JSON.stringify(reg) === JSON.stringify([...FEATURE_KEYS].sort()), JSON.stringify(reg));
check('grandfather override created for vendor already using online payments', one(`SELECT 1 x FROM vendor_feature_overrides WHERE vendor_id=? AND feature_key='orders.web_checkout'`, OLD) !== undefined);
check('no grandfather override for a vendor that never used web checkout', one(`SELECT 1 x FROM vendor_feature_overrides WHERE vendor_id=?`, OLDQUIET) === undefined);

// --- User example: Vendor A (basic) vs Vendor B (premium + overrides)
const A = mkVendor('vendor-a'); const B = mkVendor('vendor-b');
run(`UPDATE vendor_subscriptions SET status='cancelled' WHERE vendor_id=?`, B);
run(`INSERT INTO vendor_subscriptions(id,vendor_id,plan_id,status,billing_interval,currency,amount_minor,starts_at,current_period_start,created_at,updated_at) VALUES(?,?,'plan_premium','active','monthly','NGN',0,?,?,?,?)`, id(), B, now(), now(), now(), now());
const eA = await loadEntitlements(d1, A), eB = await loadEntitlements(d1, B), eOld = await loadEntitlements(d1, OLD), eQ = await loadEntitlements(d1, OLDQUIET);
const on = (e, k) => e.features[k].enabled;
check('A: products/orders/customers enabled on Basic', on(eA, 'products') && on(eA, 'orders') && on(eA, 'customers'));
check('A: reviews disabled (module not released)', !on(eA, 'reviews') && eA.features.reviews.reason === 'not_released');
check('A: advanced analytics disabled', !on(eA, 'analytics.advanced'));
check('A: web checkout off on Basic plan (plan value now enforced)', !on(eA, 'orders.web_checkout') && eA.features['orders.web_checkout'].source === 'plan' && eA.features['orders.web_checkout'].reason === 'not_entitled');
check('A: product limit 50 from plan; B unlimited (-1) from plan', eA.features['products.limit'].limit === 50 && eB.features['products.limit'].limit === -1);
check('B: web checkout enabled via Premium plan', on(eB, 'orders.web_checkout'));
check('B: advanced analytics entitled but NOT effective until module ships', eB.features['analytics.advanced'].plan_value === true && !on(eB, 'analytics.advanced') && eB.features['analytics.advanced'].reason === 'not_released');
check('grandfathered vendor keeps web checkout; WhatsApp-only Basic vendor does not', on(eOld, 'orders.web_checkout') && eOld.features['orders.web_checkout'].source === 'override' && !on(eQ, 'orders.web_checkout'));

// --- Overrides: precedence, isolation, reset
const setOv = (v, k, val, reason = null) => run(`INSERT INTO vendor_feature_overrides(id,vendor_id,feature_key,value_json,reason,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(vendor_id,feature_key) DO UPDATE SET value_json=excluded.value_json`, id(), v, k, JSON.stringify(val), reason, now(), now());
setOv(A, 'orders.web_checkout', true, 'sold add-on');
setOv(B, 'customers', false);
const a2 = await loadEntitlements(d1, A), b2 = await loadEntitlements(d1, B), q2 = await loadEntitlements(d1, OLDQUIET);
check('override beats plan: A gains web checkout', on(a2, 'orders.web_checkout') && a2.features['orders.web_checkout'].source === 'override' && a2.features['orders.web_checkout'].override.reason === 'sold add-on');
check('override beats plan: B loses customers although Premium includes default-on', !on(b2, 'customers') && b2.features.customers.source === 'override');
check('TENANT ISOLATION: override on A/B does not leak to a third vendor', !on(q2, 'orders.web_checkout') && on(q2, 'customers'));
check('TENANT ISOLATION: A override did not change B and B override did not change A', on(b2, 'orders.web_checkout') && on(a2, 'customers'));
run(`DELETE FROM vendor_feature_overrides WHERE vendor_id=? AND feature_key='orders.web_checkout'`, A);
check('reset to plan removes the override', !on(await loadEntitlements(d1, A), 'orders.web_checkout'));
setOv(A, 'products.limit', 3);
check('limit override applies (3) and stays "enabled"', (await loadEntitlements(d1, A)).features['products.limit'].limit === 3);

// --- Dependencies cascade
setOv(A, 'products', false);
const a3 = await loadEntitlements(d1, A);
check('disabling products cascades: orders, orders.whatsapp, customers, analytics.basic, storefront.standard all off', ['orders', 'orders.whatsapp', 'customers', 'analytics.basic', 'storefront.standard', 'storefront.bespoke', 'products.limit'].every(k => !on(a3, k)));
check('cascade reports the blocking dependency', a3.features.orders.reason === 'dependency_disabled' && a3.features.orders.blocked_by === 'products');
check('unrelated features stay on during cascade (business_library, dashboard)', on(a3, 'business_library') && on(a3, 'dashboard'));
run(`DELETE FROM vendor_feature_overrides WHERE vendor_id=? AND feature_key='products'`, A);
check('re-enabling products restores dependents', on(await loadEntitlements(d1, A), 'orders'));

// --- Core + fail-closed behaviour of the pure resolver
const core = computeEntitlements({ vendorId: 'x', planCode: null, registry: db.prepare('SELECT * FROM feature_registry').all(), dependencies: db.prepare('SELECT * FROM feature_dependencies').all(),
  plan: [{ feature_key: 'dashboard', feature_value_json: 'false' }, { feature_key: 'orders', feature_value_json: '"yes"' }, { feature_key: 'products.limit', feature_value_json: '{oops' }],
  overrides: [{ feature_key: 'business_profile', value_json: 'false', reason: null, updated_at: now() }] });
check('core features cannot be turned off by plan or override data', core.features.dashboard.enabled && core.features.business_profile.enabled && core.features.dashboard.source === 'core');
check('malformed/wrong-typed boolean plan value fails closed', !core.features.orders.enabled && core.features.orders.reason === 'invalid_value');
check('malformed limit fails closed (not unlimited)', core.features['products.limit'].limit === 0 && !core.features['products.limit'].enabled);
check('no active subscription falls back to registry defaults (core + default-on only)', core.features.products.enabled && core.features.products.source === 'default' && !core.features['orders.web_checkout'].enabled);

// --- Referential integrity
check('override for unknown feature rejected by FK', throws(() => setOv(A, 'not.a.feature', true)) !== null);
check('override for unknown vendor rejected by FK', throws(() => setOv('nope', 'orders', true)) !== null);
check('dependency self-reference rejected', throws(() => run(`INSERT INTO feature_dependencies VALUES('orders','orders')`)) !== null);
check('deleting a vendor cascades its overrides', (() => { run('DELETE FROM vendors WHERE id=?', B); return one('SELECT COUNT(*) n FROM vendor_feature_overrides WHERE vendor_id=?', B).n === 0; })());

// --- Static enforcement coverage: every vendor-session router must carry a feature gate (or be allow-listed core).
const src = f => fs.readFileSync(`${API}/src/routes/${f}`, 'utf8');
const gated = [['vendor-products.ts', "requireFeature('products')"], ['orders.ts', "requireFeature('orders')"], ['orders.ts', "requireFeature('customers')"], ['analytics.ts', "requireFeature('analytics.basic')"],
  ['vendor-library.ts', "requireFeature('business_library')"], ['payments.ts', "requireFeature('orders.web_checkout')"]];
for (const [f, g] of gated) check(`route gate present: ${f} uses ${g}`, src(f).includes(g));
const v = src('vendor.ts');
check('route gate present: vendor.ts gates 4 domain routes + 2 integration routes', (v.match(/requireFeature\('domains\.custom'\)/g) || []).length === 4 && (v.match(/requireFeature\('storefront\.bespoke'\)/g) || []).length === 2);
const routerUses = fs.readdirSync(`${API}/src/routes`).filter(f => /^(vendor-|orders|analytics|payments)/.test(f) && !f.endsWith('.test.ts')).flatMap(f => (src(f).match(/\.use\('\*', requireVendor\(\)[^)]*\)?/g) || []).map(m => [f, m]));
check('every router-wide requireVendor() in vendor-facing files is paired with requireFeature', routerUses.length > 0 && routerUses.every(([, m]) => m.includes('requireFeature')), JSON.stringify(routerUses.filter(([, m]) => !m.includes('requireFeature'))));
check('public ordering enforces channel entitlement and storefront servability', src('orders.ts').includes("'orders.web_checkout':'orders.whatsapp'") && src('orders.ts').includes('storefrontServable'));
check('public storefront + media enforce servability', (src('storefront.ts').match(/storefrontServable/g) || []).length >= 3);
check('Paystack initialize is gated but verify/webhook stay open to reconcile existing payments', src('payments.ts').includes("featureEnabledForVendor(db, String(order.vendor_id), 'orders.web_checkout')"));

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
