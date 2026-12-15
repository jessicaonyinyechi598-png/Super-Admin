import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { createAuth } from '../auth';
import { requireVendor } from '../middleware';
import { entitlementsFor, requireFeature } from '../feature-gate';
import { CloudflareSaasError, deleteCustomHostname } from '../cloudflare-saas';

export const vendorRoute = new Hono<HonoEnv>();

// Lists only memberships belonging to the authenticated vendor identity.
vendorRoute.get('/me', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: 'unauthorized' }, 401);
  const user = session.user as typeof session.user & { role?: unknown };
  if (user.role !== 'vendor') return c.json({ error: 'vendor_account_required' }, 403);

  const memberships = await db.prepare(`SELECT m.vendor_id, m.member_role, m.status AS membership_status,
      v.status AS vendor_status, p.business_name
    FROM vendor_memberships m
    INNER JOIN vendors v ON v.id = m.vendor_id
    LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
    WHERE m.user_id = ?1 AND m.status = 'active' AND v.archived_at IS NULL
    ORDER BY m.created_at ASC`).bind(user.id).all<{
      vendor_id: string; member_role: string; membership_status: string; vendor_status: string; business_name: string | null;
    }>();
  return c.json({ user: { id: user.id, email: user.email, name: user.name }, memberships: memberships.results });
});

// What this vendor may use right now. The Vendor Portal builds its navigation from this; the API
// enforces the same answer on every gated route, so hiding a menu item is never the only control.
vendorRoute.get('/features', requireVendor(), async (c) => {
  const v = c.get('vendor');
  const ent = await entitlementsFor(c, v.vendorId);
  const features: Record<string, unknown> = {};
  for (const f of Object.values(ent.features)) features[f.key] = { enabled: f.enabled, limit: f.limit, reason: f.reason, name: f.name };
  return c.json({ plan: ent.planCode, features });
});

// Protected workspace context. All future vendor-owned routes should use this middleware
// and take vendorId from c.get('vendor'), never from request bodies or query parameters.
vendorRoute.get('/workspace', requireVendor(), async (c) => {
  const vendor = c.get('vendor');
  const profile = await c.env.DB!.prepare(`SELECT v.id, v.owner_name, v.email, v.phone, v.whatsapp,
      v.status, p.business_name, p.category, p.instagram, p.location
    FROM vendors v LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
    WHERE v.id = ?1 AND v.archived_at IS NULL`).bind(vendor.vendorId).first();
  if (!profile) return c.json({ error: 'vendor_not_found' }, 404);
  return c.json({ vendor: profile, membership: { role: vendor.memberRole }, account: {
    id: vendor.userId, email: vendor.email, name: vendor.name,
  } });
});


const cleanText = (value: unknown, max: number): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const result = value.trim();
  return result.length <= max ? (result || null) : undefined;
};

// Vendor-editable business profile. Tenant identity always comes from requireVendor().
vendorRoute.patch('/workspace', requireVendor(), async (c) => {
  const access = c.get('vendor');
  if (access.memberRole !== 'owner' && access.memberRole !== 'manager') {
    return c.json({ error: 'insufficient_membership_role' }, 403);
  }
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);

  const ownerName = cleanText(body.owner_name, 120);
  const phone = cleanText(body.phone, 40);
  const whatsapp = cleanText(body.whatsapp, 40);
  const businessName = cleanText(body.business_name, 160);
  const category = cleanText(body.category, 100);
  const instagram = cleanText(body.instagram, 120);
  const location = cleanText(body.location, 180);
  const fields = [ownerName, phone, whatsapp, businessName, category, instagram, location];
  if (fields.some((v) => v === undefined)) return c.json({ error: 'all_profile_fields_required' }, 400);
  if (ownerName === null || businessName === null) return c.json({ error: 'owner_and_business_name_required' }, 400);

  const db = c.env.DB!;
  const existing = await db.prepare('SELECT id FROM vendors WHERE id = ?1 AND archived_at IS NULL').bind(access.vendorId).first();
  if (!existing) return c.json({ error: 'vendor_not_found' }, 404);
  const ts = new Date().toISOString();
  await db.batch([
    db.prepare(`UPDATE vendors SET owner_name = ?1, phone = ?2, whatsapp = ?3, updated_by = ?4, updated_at = ?5 WHERE id = ?6`)
      .bind(ownerName, phone, whatsapp, access.userId, ts, access.vendorId),
    db.prepare(`UPDATE vendor_profiles SET business_name = ?1, category = ?2, instagram = ?3, location = ?4, updated_at = ?5 WHERE vendor_id = ?6`)
      .bind(businessName, category, instagram, location, ts, access.vendorId),
  ]);
  const updated = await db.prepare(`SELECT v.id, v.owner_name, v.email, v.phone, v.whatsapp, v.status,
      p.business_name, p.category, p.instagram, p.location
    FROM vendors v LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
    WHERE v.id = ?1 AND v.archived_at IS NULL`).bind(access.vendorId).first();
  return c.json({ vendor: updated });
});


// Vendor-visible storefront configuration. Activation remains platform-controlled.
vendorRoute.get('/storefront', requireVendor(), async (c) => {
  const access = c.get('vendor');
  const storefront = await c.env.DB!.prepare(`SELECT id, slug, status, template_key, theme_json, created_at, updated_at
    FROM storefronts WHERE vendor_id = ?1`).bind(access.vendorId).first();
  if (!storefront) return c.json({ error: 'storefront_not_provisioned' }, 404);
  return c.json({ storefront });
});


// Bespoke websites connect to the existing public storefront and commerce APIs.
// The configured origin is used for exact-origin CORS; no wildcard is issued.
vendorRoute.get('/storefront/integration', requireVendor(), requireFeature('storefront.bespoke'), async (c) => {
  const access = c.get('vendor');
  const row = await c.env.DB!.prepare(`SELECT i.mode,i.external_origin,i.status,i.updated_at,s.slug,s.status AS storefront_status
    FROM storefront_integrations i JOIN storefronts s ON s.vendor_id=i.vendor_id
    WHERE i.vendor_id=?1`).bind(access.vendorId).first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'storefront_not_provisioned' }, 404);
  return c.json({ integration: row, api: {
    storefront: `/api/storefront/${row.slug}`,
    create_order: `/api/storefront/${row.slug}/orders`,
    initialize_payment: `/api/storefront/${row.slug}/orders/{orderId}/paystack/initialize`,
  } });
});

vendorRoute.put('/storefront/integration', requireVendor(), requireFeature('storefront.bespoke'), async (c) => {
  const access = c.get('vendor');
  if (access.memberRole !== 'owner') return c.json({ error: 'owner_required' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const mode = body.mode;
  if (mode !== 'standard' && mode !== 'bespoke') return c.json({ error: 'invalid_storefront_mode' }, 400);
  let origin: string | null = null;
  if (body.external_origin !== undefined && body.external_origin !== null && body.external_origin !== '') {
    if (typeof body.external_origin !== 'string' || body.external_origin.length > 255) return c.json({ error: 'invalid_external_origin' }, 400);
    try {
      const parsed = new URL(body.external_origin);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return c.json({ error: 'https_origin_only' }, 400);
      origin = parsed.origin.toLowerCase();
    } catch { return c.json({ error: 'invalid_external_origin' }, 400); }
  }
  if (mode === 'standard') origin = null;
  if (mode === 'bespoke' && !origin) return c.json({ error: 'external_origin_required_for_bespoke' }, 400);
  const db = c.env.DB!;
  const duplicate = origin ? await db.prepare('SELECT vendor_id FROM storefront_integrations WHERE external_origin=?1 AND vendor_id<>?2').bind(origin, access.vendorId).first() : null;
  if (duplicate) return c.json({ error: 'origin_already_in_use' }, 409);
  const ts = new Date().toISOString();
  await db.prepare(`INSERT INTO storefront_integrations(id,vendor_id,mode,external_origin,status,created_at,updated_at)
    VALUES(?1,?2,?3,?4,?5,?6,?6)
    ON CONFLICT(vendor_id) DO UPDATE SET mode=excluded.mode,external_origin=excluded.external_origin,status=excluded.status,updated_at=excluded.updated_at`)
    .bind(`integration_${access.vendorId}`, access.vendorId, mode, origin, origin ? 'configured' : 'not_configured', ts).run();
  return c.json({ success: true, mode, external_origin: origin, status: origin ? 'configured' : 'not_configured' });
});


const normalizeCustomHostname = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const hostname = value.trim().toLowerCase().replace(/\.$/, '');
  if (hostname.length > 253 || hostname.length < 4 || hostname.includes('://') || hostname.includes('/') || hostname.includes(':') || hostname.includes('@')) return null;
  if (hostname === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return null;
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) return null;
  return hostname;
};

// Custom-domain requests are vendor-owned, but activation and SSL remain platform-controlled.
vendorRoute.get('/domains', requireVendor(), requireFeature('domains.custom'), async (c) => {
  const access = c.get('vendor');
  const rows = await c.env.DB!.prepare(`SELECT id, hostname, domain_type, verification_status, ssl_status, status, is_primary, verified_at, activated_at, created_at,
      cloudflare_hostname_status, cloudflare_last_checked_at, cloudflare_validation_json
    FROM storefront_domains WHERE vendor_id = ?1 AND status != 'removed' ORDER BY created_at DESC`)
    .bind(access.vendorId).all();
  const domains = (rows.results ?? []).map((row) => {
    const item = row as Record<string, unknown>;
    let cloudflareValidation: unknown = null;
    try { cloudflareValidation = item.cloudflare_validation_json ? JSON.parse(String(item.cloudflare_validation_json)) : null; } catch { cloudflareValidation = null; }
    return { ...item, cloudflare_validation: cloudflareValidation, cname_target: c.env.CLOUDFLARE_CNAME_TARGET ?? null };
  });
  return c.json({ domains });
});

vendorRoute.post('/domains', requireVendor(), requireFeature('domains.custom'), async (c) => {
  const access = c.get('vendor');
  if (access.memberRole !== 'owner') return c.json({ error: 'owner_required' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  const hostname = normalizeCustomHostname(body?.hostname);
  if (!hostname) return c.json({ error: 'invalid_hostname' }, 400);
  const db = c.env.DB!;
  const store = await db.prepare('SELECT id FROM storefronts WHERE vendor_id = ?1').bind(access.vendorId).first<{ id: string }>();
  if (!store) return c.json({ error: 'storefront_not_provisioned' }, 404);
  const existing = await db.prepare('SELECT id, vendor_id, status FROM storefront_domains WHERE hostname = ?1').bind(hostname).first<{ id: string; vendor_id: string; status: string }>();
  if (existing && existing.status !== 'removed') return c.json({ error: 'domain_already_claimed' }, 409);
  const id = crypto.randomUUID();
  const token = `vp-${crypto.randomUUID().replace(/-/g, '')}`;
  const now = new Date().toISOString();
  if (existing) {
    await db.prepare(`UPDATE storefront_domains SET storefront_id=?1, vendor_id=?2, verification_token=?3, verification_status='pending', ssl_status='not_configured', status='pending', is_primary=0, verified_at=NULL, activated_at=NULL, updated_at=?4 WHERE id=?5`)
      .bind(store.id, access.vendorId, token, now, existing.id).run();
  } else {
    await db.prepare(`INSERT INTO storefront_domains (id, storefront_id, vendor_id, hostname, domain_type, verification_token, verification_status, ssl_status, status, is_primary, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, 'custom', ?5, 'pending', 'not_configured', 'pending', 0, ?6, ?6)`)
      .bind(id, store.id, access.vendorId, hostname, token, now).run();
  }
  return c.json({ domain: { id: existing?.id ?? id, hostname, verification_status: 'pending', status: 'pending' }, dns: {
    record_type: 'TXT', name: `_vendor-platform.${hostname}`, value: token,
  }, note: 'Add this DNS TXT record, then request verification. Activation and SSL provisioning are handled separately by the platform.' }, 201);
});

vendorRoute.post('/domains/:id/verify', requireVendor(), requireFeature('domains.custom'), async (c) => {
  const access = c.get('vendor');
  const db = c.env.DB!;
  const domain = await db.prepare(`SELECT id, hostname, verification_token FROM storefront_domains WHERE id=?1 AND vendor_id=?2 AND status='pending'`)
    .bind(c.req.param('id'), access.vendorId).first<{ id: string; hostname: string; verification_token: string | null }>();
  if (!domain || !domain.verification_token) return c.json({ error: 'domain_not_found_or_not_pending' }, 404);
  const dnsName = `_vendor-platform.${domain.hostname}`;
  try {
    const response = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(dnsName)}&type=TXT`, {
      headers: { accept: 'application/dns-json' },
    });
    if (!response.ok) return c.json({ error: 'dns_lookup_unavailable' }, 502);
    const result = await response.json() as { Answer?: Array<{ data?: string; type?: number }> };
    const expected = `"${domain.verification_token}"`;
    const verified = (result.Answer ?? []).some((answer) => answer.type === 16 &&
      String(answer.data ?? '').replace(/^"|"$/g, '').replace(/"\s*"/g, '') === domain.verification_token);
    if (!verified) return c.json({ error: 'dns_txt_record_not_found', expected_record: { type: 'TXT', name: dnsName, value: domain.verification_token } }, 409);
    const now = new Date().toISOString();
    await db.prepare(`UPDATE storefront_domains SET verification_status='verified', verified_at=?1, updated_at=?1 WHERE id=?2 AND vendor_id=?3 AND status='pending'`)
      .bind(now, domain.id, access.vendorId).run();
    return c.json({ verified: true, ssl_status: 'not_configured', status: 'pending', message: 'Domain ownership verified. Platform activation and SSL provisioning are still required.' });
  } catch {
    return c.json({ error: 'dns_lookup_unavailable' }, 502);
  }
});

vendorRoute.delete('/domains/:id', requireVendor(), requireFeature('domains.custom'), async (c) => {
  const access = c.get('vendor');
  if (access.memberRole !== 'owner') return c.json({ error: 'owner_required' }, 403);
  const db = c.env.DB!;
  const domain = await db.prepare(`SELECT id, cloudflare_custom_hostname_id FROM storefront_domains WHERE id=?1 AND vendor_id=?2 AND status!='removed'`)
    .bind(c.req.param('id'), access.vendorId).first<{ id: string; cloudflare_custom_hostname_id: string | null }>();
  if (!domain) return c.json({ error: 'domain_not_found' }, 404);
  if (domain.cloudflare_custom_hostname_id) {
    try { await deleteCustomHostname(c.env, domain.cloudflare_custom_hostname_id); }
    catch (error) {
      if (error instanceof CloudflareSaasError) return c.json({ error: 'cloudflare_domain_removal_failed', detail: error.message }, error.status as 409);
      return c.json({ error: 'cloudflare_domain_removal_failed' }, 502);
    }
  }
  await db.prepare(`UPDATE storefront_domains SET status='removed', is_primary=0, cloudflare_hostname_status='deleted', updated_at=?1 WHERE id=?2 AND vendor_id=?3`)
    .bind(new Date().toISOString(), domain.id, access.vendorId).run();
  return c.json({ removed: true });
});

// A single tenant-scoped snapshot powers the Vendor Portal overview. The vendor ID
// is resolved by requireVendor(), never accepted from a request parameter or body.
vendorRoute.get('/overview', requireVendor(), async (c) => {
  const db = c.env.DB!;
  const vendorId = c.get('vendor').vendorId;
  const f = (await entitlementsFor(c, vendorId)).features;
  const none = Promise.resolve(null);
  // Counts for a module the vendor is not entitled to are not queried or returned.
  const emptyRows = { results: [] as never[] };
  const [products, orders, customers, revenue, recentOrders] = await Promise.all([
    f.products?.enabled ? db.prepare(`SELECT COUNT(*) AS total FROM products WHERE vendor_id=?1 AND archived_at IS NULL`)
      .bind(vendorId).first<{ total: number }>() : none as Promise<{ total: number } | null>,
    f.orders?.enabled ? db.prepare(`SELECT COUNT(*) AS total,
        SUM(CASE WHEN order_status IN ('pending','confirmed','processing') THEN 1 ELSE 0 END) AS open
      FROM orders WHERE vendor_id=?1`).bind(vendorId).first<{ total: number; open: number | null }>() : none as Promise<{ total: number; open: number | null } | null>,
    f.customers?.enabled ? db.prepare(`SELECT COUNT(*) AS total FROM customers WHERE vendor_id=?1`)
      .bind(vendorId).first<{ total: number }>() : none as Promise<{ total: number } | null>,
    f.orders?.enabled ? db.prepare(`SELECT currency, COALESCE(SUM(total_minor),0) AS total
      FROM orders WHERE vendor_id=?1 AND created_at>=?2
        AND payment_status IN ('paid','offline') AND order_status<>'cancelled' GROUP BY currency`)
      .bind(vendorId, new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
      .all<{ total: number; currency: string }>() : Promise.resolve(emptyRows as { results: { total: number; currency: string }[] }),
    f.orders?.enabled ? db.prepare(`SELECT id, order_number, customer_name, total_minor, currency, order_status,
        payment_status, ordering_channel, created_at
      FROM orders WHERE vendor_id=?1 ORDER BY created_at DESC LIMIT 5`)
      .bind(vendorId).all() : Promise.resolve(emptyRows as { results: unknown[] }),
  ]);

  return c.json({
    summary: {
      products_count: products ? Number(products.total ?? 0) : null,
      orders_count: orders ? Number(orders.total ?? 0) : null,
      open_orders_count: orders ? Number(orders.open ?? 0) : null,
      customers_count: customers ? Number(customers.total ?? 0) : null,
      revenue_30d: (revenue.results ?? []).map(row => ({ total_minor: Number(row.total ?? 0), currency: row.currency })),
    },
    recent_orders: recentOrders.results ?? [],
  });
});
