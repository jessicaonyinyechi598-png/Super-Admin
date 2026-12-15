import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireVendor } from '../middleware';
import { featureEnabledForVendor, requireFeature, storefrontServable } from '../feature-gate';

export const vendorOrdersRoute = new Hono<HonoEnv>();
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const canManage = (role: string) => role === 'owner' || role === 'manager';
const orderTransitions: Record<string, string[]> = { pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'], processing: ['completed', 'cancelled'], completed: [], cancelled: [] };
const paymentTransitions: Record<string, string[]> = { pending: ['paid', 'failed', 'offline'], failed: ['pending', 'paid', 'offline'], offline: ['paid', 'refunded'], paid: ['refunded'], refunded: [] };

vendorOrdersRoute.use('*', requireVendor(), requireFeature('orders'));
vendorOrdersRoute.get('/', async c => {
  const vendorId = c.get('vendor').vendorId;
  const status = c.req.query('status') ?? '';
  const rows = await c.env.DB!.prepare(`SELECT id,order_number,ordering_channel,order_status,payment_status,customer_name,customer_phone,subtotal_minor,total_minor,currency,created_at FROM orders WHERE vendor_id=?1 AND (?2='' OR order_status=?2) ORDER BY created_at DESC LIMIT 200`).bind(vendorId,status).all();
  return c.json({ orders: rows.results ?? [] });
});
vendorOrdersRoute.get('/:id', async c => {
  const v = c.get('vendor').vendorId, oid = c.req.param('id'), db = c.env.DB!;
  const order = await db.prepare('SELECT * FROM orders WHERE id=?1 AND vendor_id=?2').bind(oid,v).first();
  if (!order) return c.json({error:'order_not_found'},404);
  const items = await db.prepare('SELECT * FROM order_items WHERE order_id=?1 AND vendor_id=?2 ORDER BY created_at').bind(oid,v).all();
  const events = await db.prepare('SELECT event_type,previous_value,new_value,created_at FROM order_events WHERE order_id=?1 AND vendor_id=?2 ORDER BY created_at ASC').bind(oid,v).all();
  const fulfillmentEvents = await db.prepare('SELECT event_type,previous_value,new_value,note,created_at FROM fulfillment_events WHERE order_id=?1 AND vendor_id=?2 ORDER BY created_at ASC').bind(oid,v).all();
  return c.json({order,items:items.results ?? [],events:events.results ?? [],fulfillmentEvents:fulfillmentEvents.results ?? []});
});
vendorOrdersRoute.patch('/:id', async c => {
  const a=c.get('vendor'); if(!canManage(a.memberRole)) return c.json({error:'insufficient_membership_role'},403);
  const b=await c.req.json().catch(()=>null) as Record<string,unknown>|null; if(!b) return c.json({error:'invalid_json'},400);
  const status=b.order_status, payment=b.payment_status;
  if(status!==undefined && !Object.hasOwn(orderTransitions,String(status))) return c.json({error:'invalid_order_status'},400);
  if(payment!==undefined && !Object.hasOwn(paymentTransitions,String(payment))) return c.json({error:'invalid_payment_status'},400);
  if(status===undefined && payment===undefined) return c.json({error:'nothing_to_update'},400);
  const db=c.env.DB!, v=a.vendorId, oid=c.req.param('id');
  const current=await db.prepare('SELECT order_status,payment_status,ordering_channel FROM orders WHERE id=?1 AND vendor_id=?2').bind(oid,v).first<{order_status:string;payment_status:string;ordering_channel:string}>();
  if(!current) return c.json({error:'order_not_found'},404);
  if(status!==undefined && status!==current.order_status && !orderTransitions[current.order_status]?.includes(String(status))) return c.json({error:'invalid_order_status_transition',from:current.order_status,to:status},409);
  if(payment!==undefined && payment!==current.payment_status && !paymentTransitions[current.payment_status]?.includes(String(payment))) return c.json({error:'invalid_payment_status_transition',from:current.payment_status,to:payment},409);
  if (payment === 'paid' && current.ordering_channel === 'web' && current.payment_status === 'pending') return c.json({error:'verify_online_payment_or_record_offline_first'},409);
  const nextPayment=String(payment??current.payment_status), nextStatus=String(status??current.order_status);
  if(nextStatus==='completed' && !['paid','offline'].includes(nextPayment)) return c.json({error:'payment_required_before_completion'},409);
  let result; try { result=await db.prepare('UPDATE orders SET order_status=COALESCE(?1,order_status),payment_status=COALESCE(?2,payment_status),updated_at=?3 WHERE id=?4 AND vendor_id=?5').bind(status??null,payment??null,now(),oid,v).run(); } catch(e) { if(String(e).includes('insufficient_stock')) return c.json({error:'insufficient_stock_to_confirm_order'},409); throw e; }
  if(!result.meta.changes) return c.json({error:'order_not_found'},404);
  return c.json({order:await db.prepare('SELECT * FROM orders WHERE id=?1 AND vendor_id=?2').bind(oid,v).first()});
});


const fulfillmentTransitions: Record<string, string[]> = {
  pending: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'],
  ready: ['dispatched', 'delivered', 'pickup_ready', 'cancelled'],
  dispatched: ['delivered'], delivered: [], pickup_ready: ['collected'], collected: [], cancelled: []
};

vendorOrdersRoute.patch('/:id/fulfillment', async c => {
  const actor = c.get('vendor');
  if (!canManage(actor.memberRole)) return c.json({ error: 'insufficient_membership_role' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const db = c.env.DB!, vendorId = actor.vendorId, orderId = c.req.param('id'), timestamp = now();
  const current = await db.prepare('SELECT fulfillment_status,delivery_method FROM orders WHERE id=?1 AND vendor_id=?2').bind(orderId,vendorId).first<{fulfillment_status:string;delivery_method:string}>();
  if (!current) return c.json({ error: 'order_not_found' }, 404);
  const status = body.fulfillment_status;
  const method = body.delivery_method;
  if (status !== undefined && (typeof status !== 'string' || !Object.hasOwn(fulfillmentTransitions,status))) return c.json({ error: 'invalid_fulfillment_status' }, 400);
  if (method !== undefined && method !== 'delivery' && method !== 'pickup') return c.json({ error: 'invalid_delivery_method' }, 400);
  if (status !== undefined && status !== current.fulfillment_status && !fulfillmentTransitions[current.fulfillment_status]?.includes(status as string)) return c.json({ error: 'invalid_fulfillment_transition', from: current.fulfillment_status, to: status }, 409);
  const shipping = (key: string, max: number) => typeof body[key] === 'string' ? (body[key] as string).trim().slice(0,max) || null : null;
  const shippingProvider = body.shipping_provider === undefined ? undefined : shipping('shipping_provider',120);
  const trackingReference = body.tracking_reference === undefined ? undefined : shipping('tracking_reference',120);
  const note = body.fulfillment_note === undefined ? undefined : shipping('fulfillment_note',1000);
  const nextStatus = typeof status === 'string' ? status : current.fulfillment_status;
  if (nextStatus === 'dispatched' && method !== 'pickup' && current.delivery_method !== 'pickup' && !trackingReference && !shippingProvider) {
    // Dispatch may be recorded without a courier, but require a delivery address.
    const address = await db.prepare('SELECT delivery_address FROM orders WHERE id=?1 AND vendor_id=?2').bind(orderId,vendorId).first<{delivery_address:string|null}>();
    if (!address?.delivery_address) return c.json({ error: 'delivery_address_required_before_dispatch' }, 409);
  }
  const sets = ['updated_at=?1']; const values: unknown[] = [timestamp];
  const add = (column:string,value:unknown) => { values.push(value); sets.push(`${column}=?${values.length}`); };
  if (status !== undefined) { add('fulfillment_status',status); if(status==='dispatched') add('dispatched_at',timestamp); if(status==='delivered'||status==='collected') add('delivered_at',timestamp); }
  if (method !== undefined) add('delivery_method',method);
  if (shippingProvider !== undefined) add('shipping_provider',shippingProvider);
  if (trackingReference !== undefined) add('tracking_reference',trackingReference);
  if (note !== undefined) add('fulfillment_note',note);
  values.push(orderId,vendorId);
  await db.prepare(`UPDATE orders SET ${sets.join(',')} WHERE id=?${values.length-1} AND vendor_id=?${values.length}`).bind(...values).run();
  const order = await db.prepare('SELECT * FROM orders WHERE id=?1 AND vendor_id=?2').bind(orderId,vendorId).first();
  return c.json({ order });
});

export const vendorCustomersRoute = new Hono<HonoEnv>();
vendorCustomersRoute.use('*', requireVendor(), requireFeature('customers'));
vendorCustomersRoute.get('/', async c => {
  const vendorId = c.get('vendor').vendorId;
  const q = (c.req.query('q') || '').trim().slice(0,100);
  const rows = await c.env.DB!.prepare(`SELECT c.id,c.name,c.email,c.phone,c.internal_notes,c.created_at,c.updated_at,COUNT(o.id) AS order_count,MAX(o.created_at) AS last_order_at FROM customers c LEFT JOIN orders o ON o.vendor_id=c.vendor_id AND o.customer_id=c.id WHERE c.vendor_id=?1 AND (?2='' OR c.name LIKE ?3 OR c.phone LIKE ?3 OR c.email LIKE ?3) GROUP BY c.id ORDER BY last_order_at DESC,c.created_at DESC LIMIT 300`).bind(vendorId,q,`%${q}%`).all();
  return c.json({ customers: rows.results ?? [] });
});
vendorCustomersRoute.get('/:id', async c => {
  const vendorId=c.get('vendor').vendorId, customerId=c.req.param('id'), db=c.env.DB!;
  const customer=await db.prepare('SELECT id,name,email,phone,internal_notes,created_at,updated_at FROM customers WHERE id=?1 AND vendor_id=?2').bind(customerId,vendorId).first();
  if(!customer) return c.json({error:'customer_not_found'},404);
  const orders=await db.prepare('SELECT id,order_number,ordering_channel,order_status,payment_status,fulfillment_status,total_minor,currency,created_at FROM orders WHERE vendor_id=?1 AND customer_id=?2 ORDER BY created_at DESC LIMIT 100').bind(vendorId,customerId).all();
  return c.json({customer,orders:orders.results??[]});
});
vendorCustomersRoute.patch('/:id', async c => {
  const actor=c.get('vendor'); if(!canManage(actor.memberRole)) return c.json({error:'insufficient_membership_role'},403);
  const body=await c.req.json().catch(()=>null) as Record<string,unknown>|null; if(!body) return c.json({error:'invalid_json'},400);
  if(body.internal_notes!==undefined && typeof body.internal_notes!=='string') return c.json({error:'invalid_internal_notes'},400);
  const result=await c.env.DB!.prepare('UPDATE customers SET internal_notes=?1,updated_at=?2 WHERE id=?3 AND vendor_id=?4').bind(typeof body.internal_notes==='string'?body.internal_notes.trim().slice(0,2000):null,now(),c.req.param('id'),actor.vendorId).run();
  if(!result.meta.changes) return c.json({error:'customer_not_found'},404);
  return c.json({success:true});
});

// Public order creation shares one commerce path for web checkout and WhatsApp.
export const publicOrdersRoute = new Hono<HonoEnv>();
publicOrdersRoute.post('/:slug/orders', async c => {
  const db=c.env.DB!; if(!db) return c.json({error:'database_unavailable'},503);
  const slug=c.req.param('slug').trim().toLowerCase();
  const store=await db.prepare(`SELECT s.vendor_id,v.whatsapp,v.phone FROM storefronts s JOIN vendors v ON v.id=s.vendor_id WHERE s.slug=?1 AND s.status='active' AND v.status='active' AND v.archived_at IS NULL`).bind(slug).first<{vendor_id:string;whatsapp:string|null;phone:string|null}>();
  if(!store) return c.json({error:'storefront_not_found'},404);
  const body=await c.req.json().catch(()=>null) as Record<string,unknown>|null;
  if(!body) return c.json({error:'invalid_json'},400);
  const channel=body.ordering_channel;
  if(channel!=='whatsapp'&&channel!=='web') return c.json({error:'invalid_ordering_channel'},400);
  // Entitlements are enforced for customers too: a disabled channel cannot be used through a direct API call.
  if(!await storefrontServable(db,store.vendor_id)) return c.json({error:'storefront_not_found'},404);
  if(!await featureEnabledForVendor(db,store.vendor_id,'orders',channel==='web'?'orders.web_checkout':'orders.whatsapp')) return c.json({error:'ordering_channel_unavailable'},403);
  const name=typeof body.customer_name==='string'?body.customer_name.trim().slice(0,160):'';
  const phone=typeof body.customer_phone==='string'?body.customer_phone.trim().slice(0,40):'';
  const email=typeof body.customer_email==='string'?body.customer_email.trim().slice(0,180):null;
  if(!name||!phone) return c.json({error:'customer_name_and_phone_required'},400);
  if(channel==='web' && (typeof body.delivery_address!=='string'||!body.delivery_address.trim())) return c.json({error:'delivery_address_required'},400);
  const raw=Array.isArray(body.items)?body.items:[];
  if(raw.length<1||raw.length>30) return c.json({error:'invalid_order_items'},400);
  const requested=new Map<string,number>();
  for(const item of raw){const x=item as Record<string,unknown>; const pid=typeof x.product_id==='string'?x.product_id:''; const qty=x.quantity; if(!pid||!Number.isSafeInteger(qty)||Number(qty)<1||Number(qty)>50)return c.json({error:'invalid_order_item'},400); requested.set(pid,(requested.get(pid)??0)+Number(qty));}
  const ids=[...requested.keys()], marks=ids.map((_,i)=>`?${i+2}`).join(',');
  const rows=await db.prepare(`SELECT id,name,sku,price_minor,currency,availability,stock_quantity FROM products WHERE vendor_id=?1 AND archived_at IS NULL AND availability IN ('available','preorder') AND (stock_quantity IS NULL OR stock_quantity>0) AND id IN (${marks})`).bind(store.vendor_id,...ids).all<{id:string;name:string;sku:string|null;price_minor:number|null;currency:string;availability:string;stock_quantity:number|null}>();
  if((rows.results??[]).length!==ids.length) return c.json({error:'one_or_more_products_unavailable'},409);
  const byId=new Map((rows.results??[]).map(p=>[p.id,p])); const currencies=new Set((rows.results??[]).map(p=>p.currency));
  if(currencies.size!==1) return c.json({error:'mixed_currency_not_supported'},400);
  let total=0; const items=[] as Array<{product_id:string;product_name:string;product_sku:string|null;unit_price_minor:number;quantity:number;line_total_minor:number}>;
  for(const [pid,qty] of requested){const p=byId.get(pid)!;if(p.stock_quantity!==null&&p.stock_quantity<qty)return c.json({error:'insufficient_stock',product_id:pid,available:p.stock_quantity},409);if(p.price_minor===null)return c.json({error:'product_price_required_for_checkout',product_id:pid},400);const line=p.price_minor*qty;if(!Number.isSafeInteger(line)||!Number.isSafeInteger(total+line))return c.json({error:'order_total_overflow'},400);total+=line;items.push({product_id:pid,product_name:p.name,product_sku:p.sku,unit_price_minor:p.price_minor,quantity:qty,line_total_minor:line});}
  const ts=now(), orderId=id(), orderNumber=`${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0,6).toUpperCase()}`;
  const paymentToken = channel === 'web' ? `${crypto.randomUUID()}${crypto.randomUUID()}` : null;
  const paymentTokenHash = paymentToken ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(paymentToken)))].map(b=>b.toString(16).padStart(2,'0')).join('') : null;
  const customer=await db.prepare('SELECT id FROM customers WHERE vendor_id=?1 AND phone=?2 LIMIT 1').bind(store.vendor_id,phone).first<{id:string}>();
  const customerId=customer?.id??id();
  const statements=[] as D1PreparedStatement[];
  if(!customer) statements.push(db.prepare('INSERT INTO customers (id,vendor_id,name,email,phone,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?6)').bind(customerId,store.vendor_id,name,email,phone,ts));
  else statements.push(db.prepare('UPDATE customers SET name=?1,email=COALESCE(?2,email),updated_at=?3 WHERE id=?4 AND vendor_id=?5').bind(name,email,ts,customerId,store.vendor_id));
  statements.push(db.prepare(`INSERT INTO orders (id,vendor_id,customer_id,order_number,ordering_channel,order_status,payment_status,customer_name,customer_email,customer_phone,delivery_address,customer_note,currency,subtotal_minor,total_minor,payment_token_hash,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,'pending','pending',?6,?7,?8,?9,?10,?11,?12,?12,?13,?14,?14)`).bind(orderId,store.vendor_id,customerId,orderNumber,channel,name,email,phone,typeof body.delivery_address==='string'?body.delivery_address.trim().slice(0,1000):null,typeof body.customer_note==='string'?body.customer_note.trim().slice(0,1000):null,rows.results![0].currency,total,paymentTokenHash,ts));
  for(const item of items) statements.push(db.prepare('INSERT INTO order_items (id,vendor_id,order_id,product_id,product_name,product_sku,unit_price_minor,quantity,line_total_minor,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)').bind(id(),store.vendor_id,orderId,item.product_id,item.product_name,item.product_sku,item.unit_price_minor,item.quantity,item.line_total_minor,ts));
  await db.batch(statements);
  const lines=items.map(i=>`${i.quantity} x ${i.product_name} - ${(i.line_total_minor/100).toFixed(2)}`).join('\n');
  const message=`Hello, I placed order ${orderNumber}.\n${lines}\nTotal: ${rows.results![0].currency} ${(total/100).toFixed(2)}\nName: ${name}\nPhone: ${phone}`;
  const wa=(store.whatsapp||store.phone||'').replace(/\D/g,'');
  return c.json({order:{id:orderId,order_number:orderNumber,ordering_channel:channel,order_status:'pending',payment_status:'pending',total_minor:total,currency:rows.results![0].currency},payment_token:paymentToken,whatsapp_url:channel==='whatsapp'&&wa?`https://wa.me/${wa}?text=${encodeURIComponent(message)}`:null},201);
});
