// Executable SQL-level verification of the onboarding journey with two vendors (no Workers runtime needed).
// Run: node --experimental-strip-types --no-warnings apps/api/scripts/verify-onboarding-sql.mjs   (Node 22.6+)
// It applies every migration to an in-memory SQLite database and exercises the exact SQL used by the routes.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { READINESS_SQL, buildSteps, summarise } from '../src/routes/readiness.ts';

import { fileURLToPath } from 'node:url';
const API = fileURLToPath(new URL('..', import.meta.url));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
db.exec(`CREATE TABLE user(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,emailVerified INTEGER NOT NULL DEFAULT 0,image TEXT,createdAt TEXT,updatedAt TEXT,role TEXT DEFAULT 'support',twoFactorEnabled INTEGER);`);
for (const f of fs.readdirSync(`${API}/migrations`).filter(f=>f.endsWith('.sql')).sort()) db.exec(fs.readFileSync(`${API}/migrations/${f}`,'utf8'));

let pass=0, fail=0;
const check=(name,cond,detail='')=>{ if(cond){pass++;console.log('PASS',name);} else {fail++;console.log('FAIL',name,detail);} };
const throws=(fn)=>{ try{fn();return null;}catch(e){return String(e.message||e);} };
const now=()=>new Date().toISOString();
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
const id=()=>crypto.randomUUID();
const one=(sql,...a)=>db.prepare(sql).get(...a);
const all=(sql,...a)=>db.prepare(sql).all(...a);
const run=(sql,...a)=>db.prepare(sql).run(...a);

// --- seed admin + two vendors exactly as vendors.ts creates them
run(`INSERT INTO user(id,name,email,emailVerified,role,twoFactorEnabled) VALUES('admin1','Admin','admin@x.com',1,'super_admin',1)`);
function createVendor(name,email,wa){
  const vid=id(), ts=now();
  run(`INSERT INTO vendors(id,owner_name,email,phone,whatsapp,status,source,created_by,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,'pending','manual','admin1','admin1',?,?)`,vid,name+' Owner',email,null,wa,ts,ts);
  run(`INSERT INTO vendor_profiles(vendor_id,business_name,category,instagram,location,extra_fields_json,created_at,updated_at) VALUES(?,?,?,?,?,'{}',?,?)`,vid,name,'Wigs',null,'Lagos',ts,ts);
  run(`INSERT INTO storefronts(id,vendor_id,slug,status,template_key,theme_json,created_at,updated_at) VALUES(?,?,?,'draft','standard','{}',?,?)`,id(),vid,name.toLowerCase()+'-'+vid.slice(0,6),ts,ts);
  return vid;
}
const A=createVendor('Alpha Hair','a@alpha.com','+2348011111111');
const B=createVendor('Beta Hair','b@beta.com',null);
const readiness=(vid)=>one(`${READINESS_SQL} AND v.id = ?2`, now(), vid);
const stepsOf=(vid)=>Object.fromEntries(buildSteps(readiness(vid)).map(s=>[s.key,s.complete]));

// 1 initial state
let sa=stepsOf(A), sb=stepsOf(B);
check('A starts with business info only', sa.business_info && !sa.invitation_sent && !sa.account_activated && !sa.ready_for_handover);
check('B has no WhatsApp step', sb.whatsapp_configured===false);

// 2 invitation lifecycle (SQL exactly as in vendor-onboarding.ts)
const tokenA='tokA-'+crypto.randomUUID()+crypto.randomUUID();
const invA=id();
run(`INSERT INTO vendor_invitations(id,email,token_hash,vendor_id,invited_by,expires_at,created_at) VALUES(?,?,?,?,?,?,?)`,invA,'a@alpha.com',sha(tokenA),A,'admin1',new Date(Date.now()+7*864e5).toISOString(),now());
check('link generated but not emailed => invitation step still incomplete', stepsOf(A).invitation_sent===false);
run(`UPDATE vendor_invitations SET sent_at=?, delivery_method='email' WHERE id=?`,now(),invA);
check('emailed => invitation step complete', stepsOf(A).invitation_sent===true);
const claimSql=`UPDATE vendor_invitations SET accepted_at = ?1 WHERE id = ?2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?1`;
check('first claim succeeds', run(claimSql,now(),invA).changes===1);
check('second claim (replay) rejected', run(claimSql,now(),invA).changes===0);
const lookup=`SELECT id FROM vendor_invitations WHERE token_hash = ?1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?2`;
check('used token no longer validates', one(lookup,sha(tokenA),now())===undefined);
// expired + revoked
const tokE='tokE-'+id()+id(), tokR='tokR-'+id()+id();
run(`INSERT INTO vendor_invitations(id,email,token_hash,vendor_id,invited_by,expires_at,created_at) VALUES(?,?,?,?,?,?,?)`,id(),'b@beta.com',sha(tokE),B,'admin1',new Date(Date.now()-1000).toISOString(),now());
check('expired invitation rejected', one(lookup,sha(tokE),now())===undefined);
const invR=id();
run(`INSERT INTO vendor_invitations(id,email,token_hash,vendor_id,invited_by,expires_at,created_at) VALUES(?,?,?,?,?,?,?)`,invR,'b@beta.com',sha(tokR),B,'admin1',new Date(Date.now()+864e5).toISOString(),now());
check('live invitation validates', one(lookup,sha(tokR),now())!==undefined);
// re-issue: revoke earlier unused, as the new POST /invitations does
run(`UPDATE vendor_invitations SET revoked_at = ?1 WHERE vendor_id = ?2 AND accepted_at IS NULL AND revoked_at IS NULL`,now(),B);
check('revoked invitation rejected', one(lookup,sha(tokR),now())===undefined);
check('unknown token rejected', one(lookup,sha('nope'),now())===undefined);

// 3 account activation + membership + login evidence
run(`INSERT INTO user(id,name,email,emailVerified,role) VALUES('uA','Alpha Owner','a@alpha.com',1,'vendor')`);
run(`INSERT INTO vendor_memberships(id,vendor_id,user_id,member_role,status,invited_by,created_at,updated_at) VALUES(?,?,?,'owner','active','admin1',?,?)`,id(),A,'uA',now(),now());
check('membership => account_activated', stepsOf(A).account_activated===true);
check('no sign-in yet => access NOT verified', stepsOf(A).access_verified===false);
run(`INSERT INTO login_events(id,email,success) VALUES(?,?,0)`,id(),'a@alpha.com');
check('failed login is not evidence of access', stepsOf(A).access_verified===false);
run(`INSERT INTO login_events(id,email,success) VALUES(?,?,1)`,id(),'A@Alpha.com');
check('successful owner login (case-insensitive) => access verified', stepsOf(A).access_verified===true);
check('Vendor B unaffected by A login', stepsOf(B).access_verified===false && stepsOf(B).account_activated===false);
// duplicate owner for same vendor is a code-level guard; unique(vendor,user) at DB level
check('same user cannot hold two memberships on one vendor', throws(()=>run(`INSERT INTO vendor_memberships(id,vendor_id,user_id,member_role,status,created_at,updated_at) VALUES(?,?,?,'staff','active',?,?)`,id(),A,'uA',now(),now()))!==null);

// 4 products
const prod=(vid,name,price,stock,avail='available')=>{const pid=id();run(`INSERT INTO products(id,vendor_id,name,price_minor,currency,availability,stock_quantity,created_at,updated_at) VALUES(?,?,?,?,'NGN',?,?,?,?)`,pid,vid,name,price,avail,stock,now(),now());return pid;};
const pA1=prod(A,'Bone straight 18in',5000000,5);
const pA2=prod(A,'Sold out wig',4000000,0);
const pAunpriced=prod(A,'No price',null,null);
check('priced available product => products step complete', stepsOf(A).products_uploaded===true);
check('B (no products) incomplete', stepsOf(B).products_uploaded===false);
const pB1=prod(B,'Beta curly',3000000,10);

// 5 storefront public query (extracted from source) – zero stock hidden, tenant scoped
const src=fs.readFileSync(`${API}/src/routes/storefront.ts`,'utf8');
const m=src.match(/const products = await db\.prepare\(`([\s\S]*?)`\)\.bind\(store\.vendor_id\)/);
const pubSql=m[1].replace(/\?1/g,'?');
const listed=all(pubSql,A).map(r=>r.name).sort();
check('public list shows in-stock priced product', listed.includes('Bone straight 18in'));
check('public list hides zero-stock product (fixed defect)', !listed.includes('Sold out wig'));
check('public list never leaks vendor B products to A', !listed.includes('Beta curly'));

// 6 orders: insert as publicOrders does, check tenant scoping + inventory triggers
function order(vid,pid,qty,channel='whatsapp'){
  const oid=id(), cid=id(), ts=now(), p=one('SELECT price_minor FROM products WHERE id=? AND vendor_id=?',pid,vid);
  run(`INSERT INTO customers(id,vendor_id,name,phone,created_at,updated_at) VALUES(?,?,?,?,?,?)`,cid,vid,'Cust','0803'+Math.floor(Math.random()*1e7),ts,ts);
  run(`INSERT INTO orders(id,vendor_id,customer_id,order_number,ordering_channel,order_status,payment_status,customer_name,customer_phone,currency,subtotal_minor,total_minor,created_at,updated_at) VALUES(?,?,?,?,?,'pending','pending','Cust','080','NGN',?,?,?,?)`,oid,vid,cid,'N-'+oid.slice(0,6),channel,p.price_minor*qty,p.price_minor*qty,ts,ts);
  run(`INSERT INTO order_items(id,vendor_id,order_id,product_id,product_name,unit_price_minor,quantity,line_total_minor,created_at) VALUES(?,?,?,?,?,?,?,?,?)`,id(),vid,oid,pid,'x',p.price_minor,qty,p.price_minor*qty,ts);
  return oid;
}
const oA=order(A,pA1,2);
check('ordering step complete after first order', stepsOf(A).ordering_tested===true && stepsOf(B).ordering_tested===false);
check('vendor B order list empty', all(`SELECT id FROM orders WHERE vendor_id=?`,B).length===0);
check("A's order invisible via B-scoped lookup", one(`SELECT * FROM orders WHERE id=? AND vendor_id=?`,oA,B)===undefined);
check('cross-tenant order item rejected by composite FK', throws(()=>{const o=order(B,pB1,1); run(`INSERT INTO order_items(id,vendor_id,order_id,product_id,product_name,unit_price_minor,quantity,line_total_minor,created_at) VALUES(?,?,?,?,?,1,1,1,?)`,id(),B,o,pA1,'steal',now());})!==null);
run(`UPDATE orders SET order_status='confirmed',updated_at=? WHERE id=? AND vendor_id=?`,now(),oA,A);
check('confirm deducts stock (5 -> 3)', one('SELECT stock_quantity s FROM products WHERE id=?',pA1).s===3);
run(`UPDATE orders SET order_status='cancelled',updated_at=? WHERE id=? AND vendor_id=?`,now(),oA,A);
check('cancel restores stock (3 -> 5)', one('SELECT stock_quantity s FROM products WHERE id=?',pA1).s===5);
const big=order(A,pA1,9);
const err=throws(()=>run(`UPDATE orders SET order_status='confirmed',updated_at=? WHERE id=?`,now(),big));
check('confirm beyond stock aborts with insufficient_stock', err && err.includes('insufficient_stock'), err);
check('B update scoped by vendor cannot touch A order', run(`UPDATE orders SET order_status='confirmed' WHERE id=? AND vendor_id=?`,big,B).changes===0);

// 7 storefront gate evidence: B cannot go live (no WhatsApp, no product at time) ; A needs vendor active
const rA=readiness(A);
check('storefront step incomplete while draft', stepsOf(A).storefront_configured===false);
run(`UPDATE vendors SET status='active' WHERE id=?`,A); run(`UPDATE storefronts SET status='active' WHERE vendor_id=?`,A);
check('storefront step complete only when storefront AND vendor active', stepsOf(A).storefront_configured===true);
run(`UPDATE vendors SET status='suspended' WHERE id=?`,A);
check('suspended vendor breaks storefront step', stepsOf(A).storefront_configured===false);
run(`UPDATE vendors SET status='active' WHERE id=?`,A);
check('A reaches ready_for_handover with all evidence', stepsOf(A).ready_for_handover===true, JSON.stringify(buildSteps(readiness(A)).filter(s=>!s.complete)));
check('B is not ready (isolated progress)', stepsOf(B).ready_for_handover===false);
const list=all(`${READINESS_SQL} ORDER BY v.created_at DESC`, now()).map(summarise);
check('overview lists both vendors with distinct progress', list.length===2 && list.find(x=>x.vendor_id===A).ready_for_handover && !list.find(x=>x.vendor_id===B).ready_for_handover);

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
