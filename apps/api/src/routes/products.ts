import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireAdmin, requirePermission } from '../middleware';

export const productsRoute = new Hono<HonoEnv>();
const iso = () => new Date().toISOString();
const text = (v: unknown, max = 180): string | null =>
  typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null;
const id = () => crypto.randomUUID();

async function vendorExists(db: D1Database, vendorId: string): Promise<boolean> {
  return Boolean(await db.prepare('SELECT id FROM vendors WHERE id = ?1 AND archived_at IS NULL').bind(vendorId).first());
}

productsRoute.get('/categories', requireAdmin(), requirePermission('products.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const vendorId = c.req.query('vendorId') ?? '';
  if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const includeArchived = c.req.query('includeArchived') === 'true';
  const rows = await db.prepare(`SELECT id, vendor_id, name, description, sort_order, archived_at, created_at, updated_at
    FROM product_categories WHERE vendor_id = ?1 ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY sort_order, name`)
    .bind(vendorId).all();
  return c.json({ categories: rows.results ?? [] });
});

productsRoute.post('/categories', requireAdmin(), requirePermission('products.create'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const vendorId = text(body.vendor_id, 80); const name = text(body.name, 80);
  if (!vendorId || !name) return c.json({ error: 'vendor_id_and_name_required' }, 400);
  if (!(await vendorExists(db, vendorId))) return c.json({ error: 'vendor_not_found' }, 404);
  const categoryId = id(); const ts = iso();
  try {
    await db.prepare(`INSERT INTO product_categories (id,vendor_id,name,description,sort_order,created_by,updated_by,created_at,updated_at)
      VALUES (?1,?2,?3,?4,?5,?6,?6,?7,?7)`)
      .bind(categoryId, vendorId, name, text(body.description, 500), Number.isInteger(body.sort_order) ? body.sort_order : 0, c.get('admin').id, ts).run();
  } catch (e) { if (String(e).includes('UNIQUE')) return c.json({ error: 'category_name_exists' }, 409); throw e; }
  const category = await db.prepare('SELECT * FROM product_categories WHERE id = ?1').bind(categoryId).first();
  return c.json({ category }, 201);
});

productsRoute.patch('/categories/:id', requireAdmin(), requirePermission('products.edit'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const vendorId = text(body.vendor_id, 80); if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const current = await db.prepare('SELECT * FROM product_categories WHERE id = ?1 AND vendor_id = ?2 AND archived_at IS NULL').bind(c.req.param('id'), vendorId).first<Record<string, unknown>>();
  if (!current) return c.json({ error: 'category_not_found' }, 404);
  const name = body.name === undefined ? current.name as string : text(body.name, 80);
  if (!name) return c.json({ error: 'invalid_name' }, 400);
  try {
    await db.prepare(`UPDATE product_categories SET name=?1, description=?2, sort_order=?3, updated_by=?4, updated_at=?5 WHERE id=?6 AND vendor_id=?7`)
      .bind(name, body.description === undefined ? current.description : text(body.description, 500), body.sort_order === undefined ? current.sort_order : (Number.isInteger(body.sort_order) ? body.sort_order : current.sort_order), c.get('admin').id, iso(), c.req.param('id'), vendorId).run();
  } catch (e) { if (String(e).includes('UNIQUE')) return c.json({ error: 'category_name_exists' }, 409); throw e; }
  return c.json({ category: await db.prepare('SELECT * FROM product_categories WHERE id=?1 AND vendor_id=?2').bind(c.req.param('id'), vendorId).first() });
});

productsRoute.post('/categories/:id/archive', requireAdmin(), requirePermission('products.archive'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const vendorId = text(body.vendor_id, 80); if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const result = await db.prepare('UPDATE product_categories SET archived_at=?1, updated_by=?2, updated_at=?1 WHERE id=?3 AND vendor_id=?4 AND archived_at IS NULL')
    .bind(iso(), c.get('admin').id, c.req.param('id'), vendorId).run();
  if (!result.meta.changes) return c.json({ error: 'category_not_found' }, 404);
  return c.json({ ok: true });
});

productsRoute.get('/', requireAdmin(), requirePermission('products.view'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const vendorId = c.req.query('vendorId') ?? ''; if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const q = (c.req.query('q') ?? '').trim(); const includeArchived = c.req.query('includeArchived') === 'true';
  const rows = await db.prepare(`SELECT p.*, c.name AS category_name,
    (SELECT COUNT(*) FROM product_media pm WHERE pm.vendor_id=p.vendor_id AND pm.product_id=p.id) AS media_count
    FROM products p LEFT JOIN product_categories c ON c.id=p.category_id AND c.vendor_id=p.vendor_id
    WHERE p.vendor_id=?1 ${includeArchived ? '' : 'AND p.archived_at IS NULL'}
    AND (?2 = '' OR LOWER(p.name) LIKE '%' || LOWER(?2) || '%' OR LOWER(COALESCE(p.sku,'')) LIKE '%' || LOWER(?2) || '%')
    ORDER BY p.created_at DESC`).bind(vendorId, q).all();
  return c.json({ products: rows.results ?? [] });
});

productsRoute.post('/', requireAdmin(), requirePermission('products.create'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const vendorId = text(body.vendor_id, 80); const name = text(body.name, 180);
  if (!vendorId || !name) return c.json({ error: 'vendor_id_and_name_required' }, 400);
  if (!(await vendorExists(db, vendorId))) return c.json({ error: 'vendor_not_found' }, 404);
  const categoryId = body.category_id === null || body.category_id === '' ? null : text(body.category_id, 80);
  if (body.category_id && !categoryId) return c.json({ error: 'invalid_category_id' }, 400);
  if (categoryId && !(await db.prepare('SELECT id FROM product_categories WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(categoryId, vendorId).first())) return c.json({ error: 'category_not_found' }, 400);
  const price = body.price_minor === null || body.price_minor === undefined || body.price_minor === '' ? null : body.price_minor;
  if (price !== null && (!Number.isSafeInteger(price) || (price as number) < 0)) return c.json({ error: 'invalid_price_minor' }, 400);
  const availability = text(body.availability, 20) ?? 'available';
  if (!['available', 'sold_out', 'preorder', 'unavailable'].includes(availability)) return c.json({ error: 'invalid_availability' }, 400);
  const currency = (text(body.currency, 3) ?? 'NGN').toUpperCase(); if (!/^[A-Z]{3}$/.test(currency)) return c.json({ error: 'invalid_currency' }, 400);
  const productId = id(); const ts = iso();
  try {
    await db.prepare(`INSERT INTO products (id,vendor_id,category_id,name,description,sku,price_minor,currency,availability,created_by,updated_by,created_at,updated_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?10,?11,?11)`)
      .bind(productId, vendorId, categoryId, name, text(body.description, 4000), text(body.sku, 80), price, currency, availability, c.get('admin').id, ts).run();
  } catch (e) { if (String(e).includes('UNIQUE')) return c.json({ error: 'product_sku_exists' }, 409); throw e; }
  return c.json({ product: await db.prepare('SELECT * FROM products WHERE id=?1 AND vendor_id=?2').bind(productId, vendorId).first() }, 201);
});

productsRoute.patch('/:id', requireAdmin(), requirePermission('products.edit'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const vendorId = text(body.vendor_id, 80); if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const productId = c.req.param('id');
  const old = await db.prepare('SELECT * FROM products WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(productId, vendorId).first<Record<string, unknown>>();
  if (!old) return c.json({ error: 'product_not_found' }, 404);
  const name = body.name === undefined ? old.name as string : text(body.name, 180); if (!name) return c.json({ error: 'invalid_name' }, 400);
  const categoryId = body.category_id === undefined ? old.category_id as string | null : (body.category_id ? text(body.category_id, 80) : null);
  if (categoryId && !(await db.prepare('SELECT id FROM product_categories WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(categoryId, vendorId).first())) return c.json({ error: 'category_not_found' }, 400);
  const price = body.price_minor === undefined ? old.price_minor : (body.price_minor === '' ? null : body.price_minor);
  if (price !== null && (!Number.isSafeInteger(price) || (price as number) < 0)) return c.json({ error: 'invalid_price_minor' }, 400);
  const availability = body.availability === undefined ? old.availability as string : text(body.availability, 20);
  const currency = body.currency === undefined ? old.currency as string : (text(body.currency, 3) ?? '').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return c.json({ error: 'invalid_currency' }, 400);
  if (!availability || !['available', 'sold_out', 'preorder', 'unavailable'].includes(availability)) return c.json({ error: 'invalid_availability' }, 400);
  try {
    await db.prepare(`UPDATE products SET category_id=?1,name=?2,description=?3,sku=?4,price_minor=?5,currency=?6,availability=?7,updated_by=?8,updated_at=?9 WHERE id=?10 AND vendor_id=?11`)
      .bind(categoryId, name, body.description === undefined ? old.description : text(body.description, 4000), body.sku === undefined ? old.sku : text(body.sku, 80), price, currency, availability, c.get('admin').id, iso(), productId, vendorId).run();
  } catch (e) { if (String(e).includes('UNIQUE')) return c.json({ error: 'product_sku_exists' }, 409); throw e; }
  return c.json({ product: await db.prepare('SELECT * FROM products WHERE id=?1 AND vendor_id=?2').bind(productId, vendorId).first() });
});

productsRoute.post('/:id/archive', requireAdmin(), requirePermission('products.archive'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const vendorId = text(body.vendor_id, 80); if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const result = await db.prepare('UPDATE products SET archived_at=?1,updated_by=?2,updated_at=?1 WHERE id=?3 AND vendor_id=?4 AND archived_at IS NULL')
    .bind(iso(), c.get('admin').id, c.req.param('id'), vendorId).run();
  if (!result.meta.changes) return c.json({ error: 'product_not_found' }, 404);
  return c.json({ ok: true });
});

productsRoute.post('/media/upload', requireAdmin(), requirePermission('media.manage'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  if (!c.env.MEDIA) return c.json({ error: 'storage_unavailable' }, 503);
  const form = await c.req.raw.formData().catch(() => null);
  if (!form) return c.json({ error: 'invalid_multipart_form' }, 400);
  const vendorId = text(form.get('vendor_id'), 80);
  const file = form.get('file') as File | string | null;
  const altText = text(form.get('alt_text'), 500);
  if (!vendorId || (!file || typeof file === "string")) return c.json({ error: 'vendor_id_and_file_required' }, 400);
  if (file.size <= 0 || file.size > 50 * 1024 * 1024) return c.json({ error: 'file_size_limit_exceeded' }, 400);
  const mimeType = file.type.toLowerCase();
  const mediaType = mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('video/') ? 'video' : null;
  const allowedMime = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']);
  if (!mediaType || !allowedMime.has(mimeType)) return c.json({ error: 'unsupported_media_type' }, 400);
  if (!(await vendorExists(db, vendorId))) return c.json({ error: 'vendor_not_found' }, 404);
  const mediaId = id();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'upload';
  const storageKey = `vendors/${vendorId}/media/${mediaId}-${safeName}`;
  await c.env.MEDIA.put(storageKey, await file.arrayBuffer(), { httpMetadata: { contentType: mimeType, cacheControl: 'private, max-age=300' }, customMetadata: { vendorId, uploadedBy: c.get('admin').id } });
  try {
    await db.prepare(`INSERT INTO media_assets (id,vendor_id,storage_key,media_type,mime_type,size_bytes,original_filename,alt_text,uploaded_by,created_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)`)
      .bind(mediaId, vendorId, storageKey, mediaType, mimeType, file.size, file.name.slice(0, 255), altText, c.get('admin').id, iso()).run();
  } catch (error) {
    await c.env.MEDIA.delete(storageKey);
    throw error;
  }
  const media = await db.prepare('SELECT id,vendor_id,media_type,mime_type,size_bytes,original_filename,alt_text,created_at FROM media_assets WHERE id=?1 AND vendor_id=?2').bind(mediaId, vendorId).first();
  return c.json({ media }, 201);
});

productsRoute.get('/media/:id/content', requireAdmin(), requirePermission('media.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  if (!c.env.MEDIA) return c.json({ error: 'storage_unavailable' }, 503);
  const vendorId = c.req.query('vendorId') ?? '';
  if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const media = await db.prepare('SELECT storage_key,mime_type,original_filename FROM media_assets WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(c.req.param('id'), vendorId).first<{ storage_key: string; mime_type: string; original_filename: string | null }>();
  if (!media) return c.json({ error: 'media_not_found' }, 404);
  const object = await c.env.MEDIA.get(media.storage_key);
  if (!object) return c.json({ error: 'media_object_not_found' }, 404);
  return new Response(object.body, { headers: {
    'Content-Type': media.mime_type,
    'Content-Length': String(object.size),
    'Content-Disposition': `inline; filename="${(media.original_filename ?? 'media').replace(/["\\\r\n]/g, '_')}"`,
    'Cache-Control': 'private, max-age=300',
    'X-Content-Type-Options': 'nosniff',
  } });
});

productsRoute.get('/media', requireAdmin(), requirePermission('media.view'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const vendorId = c.req.query('vendorId') ?? ''; if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const rows = await db.prepare('SELECT id,vendor_id,storage_key,media_type,mime_type,size_bytes,original_filename,alt_text,created_at FROM media_assets WHERE vendor_id=?1 AND archived_at IS NULL ORDER BY created_at DESC').bind(vendorId).all();
  return c.json({ media: rows.results ?? [] });
});

// Registers metadata for an object already uploaded to the private R2 bucket.
// Binary upload/signing is intentionally a separate storage-delivery step.
productsRoute.post('/media', requireAdmin(), requirePermission('media.manage'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const vendorId = text(body.vendor_id, 80); const storageKey = text(body.storage_key, 500);
  const mediaType = text(body.media_type, 10); const mimeType = text(body.mime_type, 100);
  const size = body.size_bytes;
  if (!vendorId || !storageKey || !mediaType || !mimeType || !Number.isSafeInteger(size) || (size as number) <= 0 || (size as number) > 50 * 1024 * 1024) return c.json({ error: 'invalid_media_metadata' }, 400);
  if (!(await vendorExists(db, vendorId))) return c.json({ error: 'vendor_not_found' }, 404);
  if (!storageKey.startsWith(`vendors/${vendorId}/media/`)) return c.json({ error: 'invalid_storage_key' }, 400);
  if (!c.env.MEDIA) return c.json({ error: 'storage_unavailable' }, 503);
  const storedObject = await c.env.MEDIA.head(storageKey);
  if (!storedObject) return c.json({ error: 'media_object_not_found' }, 404);
  if (storedObject.size !== size) return c.json({ error: 'media_size_mismatch' }, 400);
  if (mediaType === 'image' ? !mimeType.startsWith('image/') : mediaType === 'video' ? !mimeType.startsWith('video/') : true) return c.json({ error: 'media_type_mismatch' }, 400);
  const mediaId = id(); const ts = iso();
  try {
    await db.prepare(`INSERT INTO media_assets (id,vendor_id,storage_key,media_type,mime_type,size_bytes,original_filename,alt_text,uploaded_by,created_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)`)
      .bind(mediaId, vendorId, storageKey, mediaType, mimeType, size, text(body.original_filename, 255), text(body.alt_text, 500), c.get('admin').id, ts).run();
  } catch (e) { if (String(e).includes('UNIQUE')) return c.json({ error: 'media_already_registered' }, 409); throw e; }
  return c.json({ media: await db.prepare('SELECT * FROM media_assets WHERE id=?1 AND vendor_id=?2').bind(mediaId, vendorId).first() }, 201);
});

productsRoute.get('/:id/media', requireAdmin(), requirePermission('media.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const vendorId = c.req.query('vendorId') ?? '';
  if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const product = await db.prepare('SELECT id FROM products WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(c.req.param('id'), vendorId).first();
  if (!product) return c.json({ error: 'product_not_found' }, 404);
  const rows = await db.prepare(`SELECT m.id,m.vendor_id,m.media_type,m.mime_type,m.size_bytes,m.original_filename,m.alt_text,m.created_at
    FROM product_media pm JOIN media_assets m ON m.id=pm.media_id AND m.vendor_id=pm.vendor_id
    WHERE pm.vendor_id=?1 AND pm.product_id=?2 AND m.archived_at IS NULL ORDER BY pm.sort_order,m.created_at`)
    .bind(vendorId, c.req.param('id')).all();
  return c.json({ media: rows.results ?? [] });
});

productsRoute.post('/:id/media', requireAdmin(), requirePermission('media.manage'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const vendorId = text(body.vendor_id, 80); const mediaId = text(body.media_id, 80);
  if (!vendorId || !mediaId) return c.json({ error: 'vendor_id_and_media_id_required' }, 400);
  const productId = c.req.param('id');
  const [product, media] = await Promise.all([
    db.prepare('SELECT id FROM products WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(productId, vendorId).first(),
    db.prepare('SELECT id FROM media_assets WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(mediaId, vendorId).first(),
  ]);
  if (!product || !media) return c.json({ error: 'product_or_media_not_found' }, 404);
  const ts = iso();
  await db.prepare(`INSERT INTO product_media (vendor_id,product_id,media_id,sort_order,is_primary,created_at) VALUES (?1,?2,?3,?4,?5,?6)
    ON CONFLICT(vendor_id,product_id,media_id) DO UPDATE SET sort_order=excluded.sort_order,is_primary=excluded.is_primary`)
    .bind(vendorId, productId, mediaId, Number.isInteger(body.sort_order) ? body.sort_order : 0, body.is_primary === true ? 1 : 0, ts).run();
  return c.json({ ok: true });
});

productsRoute.delete('/:id/media/:mediaId', requireAdmin(), requirePermission('media.manage'), async (c) => {
  const db = c.env.DB; if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const vendorId = c.req.query('vendorId') ?? ''; if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  await db.prepare('DELETE FROM product_media WHERE vendor_id=?1 AND product_id=?2 AND media_id=?3').bind(vendorId, c.req.param('id'), c.req.param('mediaId')).run();
  return c.json({ ok: true });
});
