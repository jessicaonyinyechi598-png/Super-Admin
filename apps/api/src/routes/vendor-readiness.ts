import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireAdmin, requirePermission } from '../middleware';
import { READINESS_SQL, buildSteps, summarise, validPhone, type ReadinessRow } from './readiness';

/**
 * Super Admin onboarding workflow routes. Logic lives in ./readiness.
 * Mounted at /api/vendors BEFORE vendorsRoute so `/onboarding` is not captured by `/:id`.
 */
export const vendorReadinessRoute = new Hono<HonoEnv>();

// Overview of every active vendor's progress.
vendorReadinessRoute.get('/onboarding', requireAdmin(), requirePermission('vendors.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const rows = await db.prepare(`${READINESS_SQL} ORDER BY v.created_at DESC LIMIT 500`).bind(new Date().toISOString()).all<ReadinessRow>();
  return c.json({ vendors: (rows.results ?? []).map(summarise) });
});

// Full checklist with evidence for one vendor.
vendorReadinessRoute.get('/:id/onboarding', requireAdmin(), requirePermission('vendors.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const row = await db.prepare(`${READINESS_SQL} AND v.id = ?2`).bind(new Date().toISOString(), c.req.param('id')).first<ReadinessRow>();
  if (!row) return c.json({ error: 'vendor_not_found' }, 404);
  return c.json({ onboarding: { ...summarise(row), steps: buildSteps(row) } });
});

// The only way a storefront becomes public (or stops being public). Going live is refused
// unless the vendor is active and has WhatsApp details and at least one sellable product.
vendorReadinessRoute.post('/:id/storefront-status', requireAdmin(), requirePermission('vendors.status'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as { status?: unknown } | null;
  const status = body?.status;
  if (status !== 'active' && status !== 'draft' && status !== 'suspended') return c.json({ error: 'invalid_storefront_status' }, 400);
  const row = await db.prepare(`${READINESS_SQL} AND v.id = ?2`).bind(new Date().toISOString(), c.req.param('id')).first<ReadinessRow>();
  if (!row || !row.storefront_slug) return c.json({ error: 'storefront_not_found' }, 404);

  if (status === 'active') {
    const blockers: string[] = [];
    if (row.status !== 'active') blockers.push(`Vendor status is "${row.status}"; set the vendor to active first.`);
    if (!validPhone(row.whatsapp)) blockers.push('Add a valid WhatsApp number to the vendor.');
    if (Number(row.products_ready) < 1) blockers.push('Add at least one priced, available product.');
    if (blockers.length) return c.json({ error: 'storefront_not_ready', blockers }, 409);
  }

  const ts = new Date().toISOString();
  const admin = c.get('admin');
  await db.batch([
    db.prepare('UPDATE storefronts SET status = ?1, updated_at = ?2 WHERE vendor_id = ?3').bind(status, ts, row.id),
    db.prepare(`INSERT INTO vendor_activity_logs (id, actor_id, actor_role, action, vendor_id, target_type, target_id, metadata_json, created_at)
      VALUES (?1, ?2, ?3, 'storefront.status_changed', ?4, 'storefront', ?5, ?6, ?7)`)
      .bind(crypto.randomUUID(), admin.id, admin.role, row.id, row.storefront_slug,
        JSON.stringify({ from_status: row.storefront_status, to_status: status }), ts),
  ]);
  return c.json({ storefront: { slug: row.storefront_slug, status, public_path: `/s/${row.storefront_slug}` } });
});
