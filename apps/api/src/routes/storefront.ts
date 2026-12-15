import { Hono } from 'hono';
import type { HonoEnv } from '../env';

import { storefrontServable } from '../feature-gate';

export const storefrontRoute = new Hono<HonoEnv>();


// Resolve an active custom hostname to its storefront. The edge must already route
// the custom hostname to this Worker and have a valid TLS certificate.
storefrontRoute.get('/resolve', async (c) => {
  const hostname = (c.req.query('hostname') || c.req.header('host') || '').trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!hostname || hostname.length > 253) return c.json({ error: 'invalid_hostname' }, 400);
  const row = await c.env.DB?.prepare(`SELECT s.slug, s.id AS storefront_id
    FROM storefront_domains d INNER JOIN storefronts s ON s.id=d.storefront_id AND s.vendor_id=d.vendor_id
    INNER JOIN vendors v ON v.id=d.vendor_id
    WHERE d.hostname=?1 AND d.status='active' AND d.verification_status='verified' AND d.ssl_status='active'
      AND s.status='active' AND v.status='active' AND v.archived_at IS NULL LIMIT 1`)
    .bind(hostname).first<{ slug: string; storefront_id: string }>();
  if (!row) return c.json({ error: 'storefront_not_found' }, 404);
  return c.json({ slug: row.slug, storefront_id: row.storefront_id });
});

// Public product media is exposed only when it is attached to a product in the
// requested active storefront. Raw media-library objects remain private.
storefrontRoute.get('/:slug/media/:mediaId', async (c) => {
  const db = c.env.DB;
  if (!db || !c.env.MEDIA) return c.json({ error: 'storage_unavailable' }, 503);
  const slug = c.req.param('slug').trim().toLowerCase();
  const mediaId = c.req.param('mediaId');
  const row = await db.prepare(`SELECT ma.storage_key, ma.mime_type, ma.original_filename, s.vendor_id
    FROM storefronts s
    INNER JOIN vendors v ON v.id=s.vendor_id AND v.status='active' AND v.archived_at IS NULL
    INNER JOIN product_media pm ON pm.vendor_id=s.vendor_id
    INNER JOIN products p ON p.id=pm.product_id AND p.vendor_id=pm.vendor_id AND p.archived_at IS NULL AND p.availability IN ('available','preorder') AND (p.stock_quantity IS NULL OR p.stock_quantity > 0)
    INNER JOIN media_assets ma ON ma.id=pm.media_id AND ma.vendor_id=pm.vendor_id AND ma.archived_at IS NULL
    WHERE s.slug=?1 AND s.status='active' AND ma.id=?2 LIMIT 1`)
    .bind(slug, mediaId).first<{ storage_key: string; mime_type: string; original_filename: string | null; vendor_id: string }>();
  if (!row || !await storefrontServable(db, row.vendor_id)) return c.json({ error: 'media_not_found' }, 404);
  const object = await c.env.MEDIA.get(row.storage_key);
  if (!object) return c.json({ error: 'media_not_found' }, 404);
  return new Response(object.body, { headers: {
    'Content-Type': row.mime_type, 'Content-Length': String(object.size),
    'Content-Disposition': `inline; filename="${(row.original_filename ?? 'product-media').replace(/["\\\r\n]/g, '_')}"`,
    'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff',
  } });
});

// Public read-only storefront endpoint. Only explicitly activated storefronts
// belonging to active, non-archived vendors are discoverable.
storefrontRoute.get('/:slug', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const slug = c.req.param('slug').trim().toLowerCase();
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return c.json({ error: 'storefront_not_found' }, 404);

  const store = await db.prepare(`SELECT s.id AS storefront_id, s.slug, s.template_key, s.theme_json,
      v.id AS vendor_id, v.owner_name, v.phone, v.whatsapp, i.mode AS integration_mode,
      p.business_name, p.category, p.instagram, p.location,
      EXISTS(SELECT 1 FROM vendor_payment_settings vps WHERE vps.vendor_id=v.id AND vps.enabled=1) AS online_payments_enabled
    FROM storefronts s
    INNER JOIN vendors v ON v.id = s.vendor_id
    LEFT JOIN storefront_integrations i ON i.vendor_id = s.vendor_id
    LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
    WHERE s.slug = ?1 AND s.status = 'active' AND v.status = 'active' AND v.archived_at IS NULL`)
    .bind(slug).first<Record<string, unknown>>();
  if (!store) return c.json({ error: 'storefront_not_found' }, 404);
  if (!await storefrontServable(db, String(store.vendor_id))) return c.json({ error: 'storefront_not_found' }, 404);

  const products = await db.prepare(`SELECT p.id, p.name, p.description, p.sku, p.price_minor, p.currency,
      p.availability, p.stock_quantity, p.category_id, c.name AS category_name,
      (SELECT ma.id FROM product_media pm INNER JOIN media_assets ma
        ON ma.id = pm.media_id AND ma.vendor_id = pm.vendor_id
        WHERE pm.vendor_id = p.vendor_id AND pm.product_id = p.id AND ma.archived_at IS NULL
        ORDER BY pm.is_primary DESC, pm.sort_order ASC LIMIT 1) AS primary_media_id
    FROM products p LEFT JOIN product_categories c
      ON c.id = p.category_id AND c.vendor_id = p.vendor_id AND c.archived_at IS NULL
    WHERE p.vendor_id = ?1 AND p.archived_at IS NULL AND p.availability IN ('available', 'preorder')
      AND (p.stock_quantity IS NULL OR p.stock_quantity > 0)
    ORDER BY p.created_at DESC`).bind(store.vendor_id).all();

  return c.json({ storefront: {
    id: store.storefront_id, slug: store.slug, template: store.template_key, integration_mode: store.integration_mode || 'standard',
    theme: JSON.parse(String(store.theme_json || '{}')),
    business: {
      name: store.business_name, owner_name: store.owner_name, phone: store.phone,
      whatsapp: store.whatsapp, category: store.category, instagram: store.instagram, location: store.location, online_payments_enabled: Boolean(store.online_payments_enabled),
    },
  }, products: products.results });
});
