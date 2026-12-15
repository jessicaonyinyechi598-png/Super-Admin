import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireVendor } from '../middleware';
import { entitlementsFor, requireFeature } from '../feature-gate';

export const vendorProductsRoute = new Hono<HonoEnv>();
const stamp = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const str = (v: unknown, n = 180): string | null => typeof v === 'string' && v.trim() && v.trim().length <= n ? v.trim() : null;
const writable = (role: string) => role === 'owner' || role === 'manager';

vendorProductsRoute.use('*', requireVendor(), requireFeature('products'));

vendorProductsRoute.get('/categories', async c => {
  const rows = await c.env.DB!.prepare('SELECT id,vendor_id,name,description,sort_order,created_at,updated_at FROM product_categories WHERE vendor_id=?1 AND archived_at IS NULL ORDER BY sort_order,name').bind(c.get('vendor').vendorId).all();
  return c.json({ categories: rows.results ?? [] });
});
vendorProductsRoute.post('/categories', async c => {
  const a = c.get('vendor'); if (!writable(a.memberRole)) return c.json({ error: 'insufficient_membership_role' }, 403);
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null; const name = b && str(b.name, 80); if (!name) return c.json({ error: 'category_name_required' }, 400);
  const id = uid(), ts = stamp();
  try { await c.env.DB!.prepare('INSERT INTO product_categories (id,vendor_id,name,description,sort_order,created_by,updated_by,created_at,updated_at) VALUES (?1,?2,?3,?4,0,?5,?5,?6,?6)').bind(id,a.vendorId,name,str(b?.description,500),a.userId,ts).run(); }
  catch (e) { if (String(e).includes('UNIQUE')) return c.json({ error: 'category_name_exists' }, 409); throw e; }
  return c.json({ category: await c.env.DB!.prepare('SELECT * FROM product_categories WHERE id=?1 AND vendor_id=?2').bind(id,a.vendorId).first() }, 201);
});
vendorProductsRoute.get('/', async c => {
  const vendorId = c.get('vendor').vendorId, q = (c.req.query('q') ?? '').trim();
  const rows = await c.env.DB!.prepare(`SELECT p.id,p.vendor_id,p.category_id,p.name,p.description,p.sku,p.price_minor,p.currency,p.availability,p.stock_quantity,p.created_at,p.updated_at,c.name AS category_name,(SELECT COUNT(*) FROM product_media pm WHERE pm.vendor_id=p.vendor_id AND pm.product_id=p.id) AS media_count FROM products p LEFT JOIN product_categories c ON c.id=p.category_id AND c.vendor_id=p.vendor_id WHERE p.vendor_id=?1 AND p.archived_at IS NULL AND (?2='' OR LOWER(p.name) LIKE '%'||LOWER(?2)||'%' OR LOWER(COALESCE(p.sku,'')) LIKE '%'||LOWER(?2)||'%') ORDER BY p.created_at DESC`).bind(vendorId,q).all();
  return c.json({ products: rows.results ?? [] });
});
vendorProductsRoute.post('/', async c => {
  const a=c.get('vendor'); if(!writable(a.memberRole)) return c.json({error:'insufficient_membership_role'},403);
  const b=await c.req.json().catch(()=>null) as Record<string,unknown>|null; if(!b) return c.json({error:'invalid_json'},400);
  const name=str(b.name); if(!name) return c.json({error:'product_name_required'},400);
  const category=b.category_id?str(b.category_id,80):null;
  if(category && !await c.env.DB!.prepare('SELECT id FROM product_categories WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(category,a.vendorId).first()) return c.json({error:'category_not_found'},400);
  const price=b.price_minor===''||b.price_minor==null?null:b.price_minor; if(price!==null&&(!Number.isSafeInteger(price)||(price as number)<0)) return c.json({error:'invalid_price_minor'},400);
  const availability=str(b.availability,20)??'available'; if(!['available','sold_out','preorder','unavailable'].includes(availability)) return c.json({error:'invalid_availability'},400);
  const currency=(str(b.currency,3)??'NGN').toUpperCase(); if(!/^[A-Z]{3}$/.test(currency)) return c.json({error:'invalid_currency'},400);
  const stock=b.stock_quantity===undefined||b.stock_quantity===null||b.stock_quantity===''?null:b.stock_quantity; if(stock!==null&&(!Number.isSafeInteger(stock)||(stock as number)<0)) return c.json({error:'invalid_stock_quantity'},400);
  // Enforce the product limit entitlement (plan, vendor override or registry default). -1 means unlimited.
  const limit=(await entitlementsFor(c,a.vendorId)).features['products.limit']?.limit??0;
  if(limit>=0){const count=await c.env.DB!.prepare('SELECT COUNT(*) AS total FROM products WHERE vendor_id=?1 AND archived_at IS NULL').bind(a.vendorId).first<{total:number}>();if((count?.total??0)>=limit)return c.json({error:'plan_product_limit_reached',limit},403);}
  const id=uid(),ts=stamp();
  try { await c.env.DB!.prepare('INSERT INTO products (id,vendor_id,category_id,name,description,sku,price_minor,currency,availability,stock_quantity,created_by,updated_by,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11,?12,?12)').bind(id,a.vendorId,category,name,str(b.description,4000),str(b.sku,80),price,currency,availability,stock,a.userId,ts).run(); }
  catch(e){if(String(e).includes('UNIQUE'))return c.json({error:'product_sku_exists'},409);throw e;}
  return c.json({product:await c.env.DB!.prepare('SELECT * FROM products WHERE id=?1 AND vendor_id=?2').bind(id,a.vendorId).first()},201);
});
vendorProductsRoute.patch('/:id', async c => {
  const a=c.get('vendor'); if(!writable(a.memberRole)) return c.json({error:'insufficient_membership_role'},403);
  const b=await c.req.json().catch(()=>null) as Record<string,unknown>|null; if(!b)return c.json({error:'invalid_json'},400);
  const db=c.env.DB!, pid=c.req.param('id'); const old=await db.prepare('SELECT * FROM products WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(pid,a.vendorId).first<Record<string,unknown>>(); if(!old)return c.json({error:'product_not_found'},404);
  const name=b.name===undefined?old.name as string:str(b.name); if(!name)return c.json({error:'invalid_name'},400);
  const category=b.category_id===undefined?old.category_id as string|null:(b.category_id?str(b.category_id,80):null);
  if(category&&!await db.prepare('SELECT id FROM product_categories WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(category,a.vendorId).first())return c.json({error:'category_not_found'},400);
  const price=b.price_minor===undefined?old.price_minor:(b.price_minor===''?null:b.price_minor);if(price!==null&&(!Number.isSafeInteger(price)||(price as number)<0))return c.json({error:'invalid_price_minor'},400);
  const availability=b.availability===undefined?old.availability as string:str(b.availability,20);if(!availability||!['available','sold_out','preorder','unavailable'].includes(availability))return c.json({error:'invalid_availability'},400);
  const currency=(b.currency===undefined?old.currency as string:str(b.currency,3)??'').toUpperCase();if(!/^[A-Z]{3}$/.test(currency))return c.json({error:'invalid_currency'},400);
  const stock=b.stock_quantity===undefined?old.stock_quantity as number|null:(b.stock_quantity===null||b.stock_quantity===''?null:b.stock_quantity);if(stock!==null&&(!Number.isSafeInteger(stock)||(stock as number)<0))return c.json({error:'invalid_stock_quantity'},400);
  try{await db.prepare('UPDATE products SET category_id=?1,name=?2,description=?3,sku=?4,price_minor=?5,currency=?6,availability=?7,stock_quantity=?8,updated_by=?9,updated_at=?10 WHERE id=?11 AND vendor_id=?12').bind(category,name,b.description===undefined?old.description:str(b.description,4000),b.sku===undefined?old.sku:str(b.sku,80),price,currency,availability,stock,a.userId,stamp(),pid,a.vendorId).run();}catch(e){if(String(e).includes('UNIQUE'))return c.json({error:'product_sku_exists'},409);throw e;}
  return c.json({product:await db.prepare('SELECT * FROM products WHERE id=?1 AND vendor_id=?2').bind(pid,a.vendorId).first()});
});
vendorProductsRoute.post('/:id/archive', async c => {
  const a=c.get('vendor');if(!writable(a.memberRole))return c.json({error:'insufficient_membership_role'},403);
  const ts=stamp(),r=await c.env.DB!.prepare('UPDATE products SET archived_at=?1,updated_by=?2,updated_at=?1 WHERE id=?3 AND vendor_id=?4 AND archived_at IS NULL').bind(ts,a.userId,c.req.param('id'),a.vendorId).run();if(!r.meta.changes)return c.json({error:'product_not_found'},404);return c.json({ok:true});
});
vendorProductsRoute.get('/media',async c=>{const rows=await c.env.DB!.prepare('SELECT id,vendor_id,media_type,mime_type,size_bytes,original_filename,alt_text,created_at FROM media_assets WHERE vendor_id=?1 AND archived_at IS NULL ORDER BY created_at DESC').bind(c.get('vendor').vendorId).all();return c.json({media:rows.results??[]});});
vendorProductsRoute.post('/media/upload',async c=>{
  const a=c.get('vendor');if(!writable(a.memberRole))return c.json({error:'insufficient_membership_role'},403);if(!c.env.MEDIA)return c.json({error:'storage_unavailable'},503);
  const f=await c.req.raw.formData().catch(()=>null);if(!f)return c.json({error:'invalid_multipart_form'},400);const file=f.get('file') as File | string | null;if((!file || typeof file === "string"))return c.json({error:'file_required'},400);if(file.size<=0||file.size>50*1024*1024)return c.json({error:'file_size_limit_exceeded'},400);
  const storageMb=(await entitlementsFor(c,a.vendorId)).features['media.storage_mb']?.limit??0;
  if(storageMb>=0){const used=await c.env.DB!.prepare('SELECT COALESCE(SUM(size_bytes),0) AS total FROM media_assets WHERE vendor_id=?1 AND archived_at IS NULL').bind(a.vendorId).first<{total:number}>();if((used?.total??0)+file.size>storageMb*1024*1024)return c.json({error:'plan_media_storage_limit_reached',limit_mb:storageMb},403);}
  const mime=file.type.toLowerCase(),type=mime.startsWith('image/')?'image':mime.startsWith('video/')?'video':null;if(!type||!new Set(['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime']).has(mime))return c.json({error:'unsupported_media_type'},400);
  const id=uid(),filename=file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,120)||'upload',key=`vendors/${a.vendorId}/media/${id}-${filename}`;
  await c.env.MEDIA.put(key,await file.arrayBuffer(),{httpMetadata:{contentType:mime,cacheControl:'private, max-age=300'},customMetadata:{vendorId:a.vendorId,uploadedBy:a.userId}});
  try{await c.env.DB!.prepare('INSERT INTO media_assets (id,vendor_id,storage_key,media_type,mime_type,size_bytes,original_filename,alt_text,uploaded_by,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)').bind(id,a.vendorId,key,type,mime,file.size,file.name.slice(0,255),str(f.get('alt_text'),500),a.userId,stamp()).run();}catch(e){await c.env.MEDIA.delete(key);throw e;}
  return c.json({media:await c.env.DB!.prepare('SELECT id,vendor_id,media_type,mime_type,size_bytes,original_filename,alt_text,created_at FROM media_assets WHERE id=?1 AND vendor_id=?2').bind(id,a.vendorId).first()},201);
});
vendorProductsRoute.get('/media/:id/content',async c=>{if(!c.env.MEDIA)return c.json({error:'storage_unavailable'},503);const m=await c.env.DB!.prepare('SELECT storage_key,mime_type,original_filename FROM media_assets WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(c.req.param('id'),c.get('vendor').vendorId).first<{storage_key:string;mime_type:string;original_filename:string|null}>();if(!m)return c.json({error:'media_not_found'},404);const o=await c.env.MEDIA.get(m.storage_key);if(!o)return c.json({error:'media_object_not_found'},404);return new Response(o.body,{headers:{'Content-Type':m.mime_type,'Content-Length':String(o.size),'Content-Disposition':`inline; filename="${(m.original_filename??'media').replace(/["\\\r\n]/g,'_')}"`,'Cache-Control':'private, max-age=300','X-Content-Type-Options':'nosniff'}});});
vendorProductsRoute.get('/:id/media',async c=>{const v=c.get('vendor').vendorId,pid=c.req.param('id');if(!await c.env.DB!.prepare('SELECT id FROM products WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(pid,v).first())return c.json({error:'product_not_found'},404);const rows=await c.env.DB!.prepare('SELECT m.id,m.vendor_id,m.media_type,m.mime_type,m.size_bytes,m.original_filename,m.alt_text,m.created_at FROM product_media pm JOIN media_assets m ON m.id=pm.media_id AND m.vendor_id=pm.vendor_id WHERE pm.vendor_id=?1 AND pm.product_id=?2 AND m.archived_at IS NULL ORDER BY pm.sort_order,m.created_at').bind(v,pid).all();return c.json({media:rows.results??[]});});
vendorProductsRoute.post('/:id/media',async c=>{const a=c.get('vendor');if(!writable(a.memberRole))return c.json({error:'insufficient_membership_role'},403);const b=await c.req.json().catch(()=>null) as Record<string,unknown>|null,mid=b&&str(b.media_id,80);if(!mid)return c.json({error:'media_id_required'},400);const pid=c.req.param('id'),v=a.vendorId,[p,m]=await Promise.all([c.env.DB!.prepare('SELECT id FROM products WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(pid,v).first(),c.env.DB!.prepare('SELECT id FROM media_assets WHERE id=?1 AND vendor_id=?2 AND archived_at IS NULL').bind(mid,v).first()]);if(!p||!m)return c.json({error:'product_or_media_not_found'},404);await c.env.DB!.prepare('INSERT INTO product_media (vendor_id,product_id,media_id,sort_order,is_primary,created_at) VALUES (?1,?2,?3,0,0,?4) ON CONFLICT(vendor_id,product_id,media_id) DO NOTHING').bind(v,pid,mid,stamp()).run();return c.json({ok:true});});
vendorProductsRoute.delete('/:id/media/:mediaId',async c=>{const a=c.get('vendor');if(!writable(a.memberRole))return c.json({error:'insufficient_membership_role'},403);await c.env.DB!.prepare('DELETE FROM product_media WHERE vendor_id=?1 AND product_id=?2 AND media_id=?3').bind(a.vendorId,c.req.param('id'),c.req.param('mediaId')).run();return c.json({ok:true});});
