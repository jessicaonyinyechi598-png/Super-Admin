import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireVendor } from '../middleware';
import { requireFeature } from '../feature-gate';

export const vendorLibraryRoute = new Hono<HonoEnv>();
const stamp = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const writable = (role: string) => role === 'owner' || role === 'manager';
const types = new Set(['caption', 'product_copy', 'faq', 'policy', 'promotion', 'note']);
const clean = (value: unknown, max: number) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;

vendorLibraryRoute.use('*', requireVendor(), requireFeature('business_library'));

vendorLibraryRoute.get('/', async c => {
  const vendorId = c.get('vendor').vendorId;
  const q = (c.req.query('q') ?? '').trim().slice(0, 100);
  const type = c.req.query('type') ?? '';
  const rows = await c.env.DB!.prepare(`SELECT id,item_type,title,content,tags,created_at,updated_at
    FROM vendor_library_items WHERE vendor_id=?1 AND archived_at IS NULL
    AND (?2='' OR item_type=?2) AND (?3='' OR LOWER(title) LIKE '%'||LOWER(?3)||'%' OR LOWER(content) LIKE '%'||LOWER(?3)||'%' OR LOWER(tags) LIKE '%'||LOWER(?3)||'%')
    ORDER BY updated_at DESC LIMIT 200`).bind(vendorId, types.has(type) ? type : '', q).all();
  return c.json({ items: rows.results ?? [] });
});

vendorLibraryRoute.post('/', async c => {
  const actor = c.get('vendor');
  if (!writable(actor.memberRole)) return c.json({ error: 'insufficient_membership_role' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const title = clean(body.title, 160), content = clean(body.content, 10000), itemType = clean(body.item_type, 30) ?? '';
  if (!title || !content || !types.has(itemType)) return c.json({ error: 'title_content_and_valid_type_required' }, 400);
  const tags = typeof body.tags === 'string' ? body.tags.trim().slice(0, 500) : '';
  const id = uid(), ts = stamp();
  await c.env.DB!.prepare(`INSERT INTO vendor_library_items (id,vendor_id,item_type,title,content,tags,created_by,updated_by,created_at,updated_at)
    VALUES (?1,?2,?3,?4,?5,?6,?7,?7,?8,?8)`).bind(id, actor.vendorId, itemType, title, content, tags, actor.userId, ts).run();
  const item = await c.env.DB!.prepare('SELECT id,item_type,title,content,tags,created_at,updated_at FROM vendor_library_items WHERE id=?1 AND vendor_id=?2').bind(id, actor.vendorId).first();
  return c.json({ item }, 201);
});

vendorLibraryRoute.patch('/:id', async c => {
  const actor = c.get('vendor');
  if (!writable(actor.memberRole)) return c.json({ error: 'insufficient_membership_role' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const old = await c.env.DB!.prepare('SELECT * FROM vendor_library_items WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(c.req.param('id'), actor.vendorId).first<Record<string, unknown>>();
  if (!old) return c.json({ error: 'library_item_not_found' }, 404);
  const title = body.title === undefined ? String(old.title) : clean(body.title, 160);
  const content = body.content === undefined ? String(old.content) : clean(body.content, 10000);
  const itemType = body.item_type === undefined ? String(old.item_type) : clean(body.item_type, 30);
  if (!title || !content || !itemType || !types.has(itemType)) return c.json({ error: 'invalid_library_item' }, 400);
  const tags = body.tags === undefined ? String(old.tags ?? '') : typeof body.tags === 'string' ? body.tags.trim().slice(0, 500) : null;
  if (tags === null) return c.json({ error: 'invalid_tags' }, 400);
  await c.env.DB!.prepare(`UPDATE vendor_library_items SET item_type=?1,title=?2,content=?3,tags=?4,updated_by=?5,updated_at=?6 WHERE id=?7 AND vendor_id=?8`)
    .bind(itemType, title, content, tags, actor.userId, stamp(), c.req.param('id'), actor.vendorId).run();
  const item = await c.env.DB!.prepare('SELECT id,item_type,title,content,tags,created_at,updated_at FROM vendor_library_items WHERE id=?1 AND vendor_id=?2').bind(c.req.param('id'), actor.vendorId).first();
  return c.json({ item });
});

vendorLibraryRoute.post('/:id/archive', async c => {
  const actor = c.get('vendor');
  if (!writable(actor.memberRole)) return c.json({ error: 'insufficient_membership_role' }, 403);
  const ts = stamp();
  const result = await c.env.DB!.prepare('UPDATE vendor_library_items SET archived_at=?1,updated_by=?2,updated_at=?1 WHERE id=?3 AND vendor_id=?4 AND archived_at IS NULL')
    .bind(ts, actor.userId, c.req.param('id'), actor.vendorId).run();
  if (!result.meta.changes) return c.json({ error: 'library_item_not_found' }, 404);
  return c.json({ ok: true });
});
