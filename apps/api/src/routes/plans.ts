import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireAdmin, requirePermission, requireVendor } from '../middleware';
import { coerceValue } from '../entitlements';

export const plansRoute = new Hono<HonoEnv>();
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const validCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z][a-z0-9_-]{1,39}$/.test(v);
const validText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max;

plansRoute.get('/', requireAdmin(), requirePermission('settings.view'), async c => {
  const rows = await c.env.DB!.prepare(`SELECT p.*, (SELECT COUNT(*) FROM vendor_subscriptions s WHERE s.plan_id=p.id AND s.status IN ('trialing','active','past_due')) AS active_subscribers FROM plans p ORDER BY p.sort_order,p.name`).all<Record<string, unknown>>();
  const features = await c.env.DB!.prepare('SELECT plan_id,feature_key,feature_value_json FROM plan_features ORDER BY feature_key').all<{plan_id:string;feature_key:string;feature_value_json:string}>();
  const byPlan = new Map<string, Record<string, unknown>>();
  for (const f of features.results ?? []) { let value: unknown = f.feature_value_json; try { value = JSON.parse(f.feature_value_json); } catch { /* keep raw string */ } const target = byPlan.get(f.plan_id) ?? {}; target[f.feature_key] = value; byPlan.set(f.plan_id,target); }
  return c.json({ plans: (rows.results ?? []).map(p => ({ ...p, features: byPlan.get(String(p.id)) ?? {} })) });
});

plansRoute.post('/', requireAdmin(), requirePermission('settings.manage'), async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b || !validCode(b.code) || !validText(b.name,80)) return c.json({error:'valid_plan_code_and_name_required'},400);
  const price = b.price_minor === null || b.price_minor === undefined || b.price_minor === '' ? null : b.price_minor;
  if (price !== null && (!Number.isSafeInteger(price) || (price as number) < 0)) return c.json({error:'invalid_price_minor'},400);
  const interval = b.billing_interval ?? 'monthly'; if (!['monthly','yearly','lifetime'].includes(String(interval))) return c.json({error:'invalid_billing_interval'},400);
  const currency = typeof b.currency === 'string' ? b.currency.toUpperCase() : 'NGN'; if (!/^[A-Z]{3}$/.test(currency)) return c.json({error:'invalid_currency'},400);
  const planId=id(), ts=now();
  try { await c.env.DB!.prepare(`INSERT INTO plans (id,code,name,description,billing_interval,price_minor,currency,is_active,sort_order,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,1,?8,?9,?9)`).bind(planId,b.code,b.name.trim(),typeof b.description==='string'?b.description.slice(0,500):null,interval,price,currency,Number.isSafeInteger(b.sort_order)?b.sort_order:0,ts).run(); }
  catch(e) { if(String(e).includes('UNIQUE')) return c.json({error:'plan_code_exists'},409); throw e; }
  return c.json({plan:await c.env.DB!.prepare('SELECT * FROM plans WHERE id=?1').bind(planId).first()},201);
});

plansRoute.patch('/:id', requireAdmin(), requirePermission('settings.manage'), async c => {
  const b = await c.req.json().catch(() => null) as Record<string, unknown> | null; if(!b) return c.json({error:'invalid_json'},400);
  if(b.features!==undefined&&(!b.features||typeof b.features!=='object'||Array.isArray(b.features)))return c.json({error:'invalid_features'},400);
  const db=c.env.DB!, planId=c.req.param('id'); const old=await db.prepare('SELECT * FROM plans WHERE id=?1').bind(planId).first<Record<string,unknown>>(); if(!old)return c.json({error:'plan_not_found'},404);
  const name=b.name===undefined?old.name:validText(b.name,80)?b.name.trim():null; if(!name)return c.json({error:'invalid_plan_name'},400);
  const price=b.price_minor===undefined?old.price_minor:b.price_minor===null||b.price_minor===''?null:b.price_minor; if(price!==null&&(!Number.isSafeInteger(price)||(price as number)<0))return c.json({error:'invalid_price_minor'},400);
  const active=b.is_active===undefined?old.is_active:b.is_active===true?1:b.is_active===false?0:null; if(active===null)return c.json({error:'invalid_active_flag'},400);
  if(b.features!==undefined){const reg=await db.prepare('SELECT key,kind FROM feature_registry').all<{key:string;kind:'boolean'|'limit'}>();const kinds=new Map((reg.results??[]).map(r=>[r.key,r.kind]));for(const [k,v] of Object.entries(b.features as Record<string,unknown>)){const kind=kinds.get(k);if(!kind)return c.json({error:'unknown_feature_key',feature:k},400);if(coerceValue(kind,v)===null)return c.json({error:'invalid_feature_value',feature:k},400);}}
  const ts=now(); await db.prepare('UPDATE plans SET name=?1,description=?2,price_minor=?3,is_active=?4,sort_order=?5,updated_at=?6 WHERE id=?7').bind(name,b.description===undefined?old.description:typeof b.description==='string'?b.description.slice(0,500):null,price,active,Number.isSafeInteger(b.sort_order)?b.sort_order:old.sort_order,ts,planId).run();
  if(b.features!==undefined){ const stmts=Object.entries(b.features as Record<string,unknown>).map(([key,value])=>db.prepare(`INSERT INTO plan_features (id,plan_id,feature_key,feature_value_json,created_at,updated_at) VALUES (?1,?2,?3,?4,?5,?5) ON CONFLICT(plan_id,feature_key) DO UPDATE SET feature_value_json=excluded.feature_value_json,updated_at=excluded.updated_at`).bind(id(),planId,key,JSON.stringify(value),ts)); if(stmts.length)await db.batch(stmts); }
  return c.json({plan:await db.prepare('SELECT * FROM plans WHERE id=?1').bind(planId).first()});
});

// Platform-controlled assignment for initial operations; payment collection is a separate future step.
plansRoute.post('/vendors/:vendorId/assign', requireAdmin(), requirePermission('vendors.edit'), async c => {
  const b=await c.req.json().catch(()=>null) as Record<string,unknown>|null; const planId=typeof b?.plan_id==='string'?b.plan_id:''; if(!planId)return c.json({error:'plan_id_required'},400);
  const db=c.env.DB!, vendorId=c.req.param('vendorId'); const [vendor,plan]=await Promise.all([db.prepare('SELECT id FROM vendors WHERE id=?1 AND archived_at IS NULL').bind(vendorId).first(),db.prepare('SELECT id,billing_interval,currency,price_minor FROM plans WHERE id=?1 AND is_active=1').bind(planId).first<{id:string;billing_interval:string;currency:string;price_minor:number|null}>()]);
  if(!vendor)return c.json({error:'vendor_not_found'},404);if(!plan)return c.json({error:'active_plan_not_found'},404);if(plan.price_minor===null)return c.json({error:'plan_price_not_configured'},409);
  const ts=now(), subId=id(), periodEnd=plan.billing_interval==='lifetime'?null:new Date(Date.now()+(plan.billing_interval==='yearly'?365:30)*86400000).toISOString();
  const current=await db.prepare(`SELECT id FROM vendor_subscriptions WHERE vendor_id=?1 AND status IN ('trialing','active','past_due')`).bind(vendorId).first<{id:string}>();
  const stmts=[]; if(current)stmts.push(db.prepare(`UPDATE vendor_subscriptions SET status='cancelled',cancelled_at=?1,updated_at=?1 WHERE id=?2`).bind(ts,current.id));
  stmts.push(db.prepare(`INSERT INTO vendor_subscriptions (id,vendor_id,plan_id,status,billing_interval,currency,amount_minor,starts_at,current_period_start,current_period_end,created_by,created_at,updated_at) VALUES (?1,?2,?3,'active',?4,?5,?6,?7,?7,?8,?9,?7,?7)`).bind(subId,vendorId,plan.id,plan.billing_interval,plan.currency,plan.price_minor??0,ts,periodEnd,c.get('admin').id));
  stmts.push(db.prepare(`INSERT INTO subscription_events (id,subscription_id,vendor_id,event_type,actor_id,metadata_json,created_at) VALUES (?1,?2,?3,'plan_assigned',?4,?5,?6)`).bind(id(),subId,vendorId,c.get('admin').id,JSON.stringify({plan_id:plan.id,source:'admin_assignment'}),ts));
  await db.batch(stmts); return c.json({subscription:await db.prepare('SELECT * FROM vendor_subscriptions WHERE id=?1').bind(subId).first()},201);
});

export const vendorSubscriptionRoute = new Hono<HonoEnv>();
vendorSubscriptionRoute.use('*', requireVendor());
vendorSubscriptionRoute.get('/', async c => {
  const vendorId=c.get('vendor').vendorId, db=c.env.DB!;
  const sub=await db.prepare(`SELECT s.id,s.status,s.billing_interval,s.currency,s.amount_minor,s.starts_at,s.current_period_start,s.current_period_end,s.cancel_at_period_end,p.code AS plan_code,p.name AS plan_name,p.description AS plan_description FROM vendor_subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.vendor_id=?1 AND s.status IN ('trialing','active','past_due') ORDER BY s.created_at DESC LIMIT 1`).bind(vendorId).first<Record<string,unknown>>();
  if(!sub)return c.json({subscription:null,features:{}});
  const rows=await db.prepare('SELECT feature_key,feature_value_json FROM plan_features WHERE plan_id=(SELECT plan_id FROM vendor_subscriptions WHERE id=?1)').bind(sub.id).all<{feature_key:string;feature_value_json:string}>();
  const features:Record<string,unknown>={}; for(const row of rows.results??[]){try{features[row.feature_key]=JSON.parse(row.feature_value_json);}catch{features[row.feature_key]=row.feature_value_json;}}
  return c.json({subscription:sub,features});
});
