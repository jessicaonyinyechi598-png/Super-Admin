import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireAdmin, requirePermission } from '../middleware';
import { coerceValue, loadEntitlements } from '../entitlements';

// Super Admin feature management. Platform-admin session only: vendor sessions are rejected by requireAdmin.
export const featuresRoute = new Hono<HonoEnv>();
const now = () => new Date().toISOString();

async function audit(db: D1Database, actor: { id: string; role: string }, action: string, vendorId: string, key: string, meta: Record<string, unknown>) {
  await db.prepare(`INSERT INTO vendor_activity_logs (id,actor_id,actor_role,action,vendor_id,target_type,target_id,metadata_json,created_at) VALUES (?1,?2,?3,?4,?5,'feature',?6,?7,?8)`)
    .bind(crypto.randomUUID(), actor.id, actor.role, action, vendorId, key, JSON.stringify(meta), now()).run();
}

// The registry itself (controlled by migrations, read-only here).
featuresRoute.get('/', requireAdmin(), requirePermission('settings.view'), async c => {
  const [reg, deps] = await c.env.DB!.batch([
    c.env.DB!.prepare('SELECT * FROM feature_registry ORDER BY sort_order'),
    c.env.DB!.prepare('SELECT feature_key,requires_key FROM feature_dependencies'),
  ]);
  return c.json({ features: reg.results, dependencies: deps.results });
});

// Effective entitlements for one vendor, with the source of each answer.
featuresRoute.get('/vendors/:vendorId', requireAdmin(), requirePermission('vendors.view'), async c => {
  const vendorId = c.req.param('vendorId');
  if (!await c.env.DB!.prepare('SELECT id FROM vendors WHERE id=?1').bind(vendorId).first()) return c.json({ error: 'vendor_not_found' }, 404);
  const ent = await loadEntitlements(c.env.DB!, vendorId);
  return c.json({ vendor_id: vendorId, plan: ent.planCode, features: Object.values(ent.features) });
});

// Set an override: body { value: boolean | number, reason?: string }. Booleans for module features, integers (>= -1) for limits.
featuresRoute.put('/vendors/:vendorId/:key', requireAdmin(), requirePermission('vendors.edit'), async c => {
  const db = c.env.DB!, vendorId = c.req.param('vendorId'), key = c.req.param('key');
  const body = await c.req.json().catch(() => null) as { value?: unknown; reason?: unknown } | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const feature = await db.prepare('SELECT key,kind,is_core FROM feature_registry WHERE key=?1').bind(key).first<{ key: string; kind: 'boolean' | 'limit'; is_core: number }>();
  if (!feature) return c.json({ error: 'unknown_feature' }, 404);
  if (feature.is_core) return c.json({ error: 'core_feature_cannot_be_changed' }, 409);
  if (!await db.prepare('SELECT id FROM vendors WHERE id=?1 AND archived_at IS NULL').bind(vendorId).first()) return c.json({ error: 'vendor_not_found' }, 404);
  const value = coerceValue(feature.kind, body.value);
  if (value === null) return c.json({ error: feature.kind === 'boolean' ? 'boolean_value_required' : 'integer_limit_required' }, 400);
  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) || null : null;
  const admin = c.get('admin'), ts = now();
  const previous = await db.prepare('SELECT value_json FROM vendor_feature_overrides WHERE vendor_id=?1 AND feature_key=?2').bind(vendorId, key).first<{ value_json: string }>();
  await db.prepare(`INSERT INTO vendor_feature_overrides (id,vendor_id,feature_key,value_json,reason,set_by,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)
    ON CONFLICT(vendor_id,feature_key) DO UPDATE SET value_json=excluded.value_json,reason=excluded.reason,set_by=excluded.set_by,updated_at=excluded.updated_at`)
    .bind(crypto.randomUUID(), vendorId, key, JSON.stringify(value), reason, admin.id, ts).run();
  await audit(db, admin, 'vendor.feature_override_set', vendorId, key, { value, previous_override: previous ? JSON.parse(previous.value_json) : null, reason });
  const ent = await loadEntitlements(db, vendorId);
  return c.json({ feature: ent.features[key] });
});

// Remove an override so the vendor falls back to its plan (or the registry default).
featuresRoute.delete('/vendors/:vendorId/:key', requireAdmin(), requirePermission('vendors.edit'), async c => {
  const db = c.env.DB!, vendorId = c.req.param('vendorId'), key = c.req.param('key'), admin = c.get('admin');
  const r = await db.prepare('DELETE FROM vendor_feature_overrides WHERE vendor_id=?1 AND feature_key=?2').bind(vendorId, key).run();
  if (!r.meta.changes) return c.json({ error: 'override_not_found' }, 404);
  await audit(db, admin, 'vendor.feature_override_cleared', vendorId, key, {});
  const ent = await loadEntitlements(db, vendorId);
  return c.json({ feature: ent.features[key] });
});
