/**
 * Phase 16 HTTP-level tests: feature entitlements are enforced by the API, not just hidden in the UI.
 *
 * STATUS: written against the existing vitest-pool-workers setup but NOT YET EXECUTED (no node_modules /
 * network where this was authored). Run `npm test -w @platform/api` after `npm install`; treat any
 * failure as a real finding. The resolver and migration are executed by `npm run verify:entitlements`.
 */
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import app from '../index';
import type { Bindings } from '../env';

const ctx = { waitUntil: (_p: Promise<unknown>) => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
const bindings = (): Bindings => ({ ...(env as Bindings), ENVIRONMENT: 'development', BETTER_AUTH_SECRET: (env as Bindings).BETTER_AUTH_SECRET || 'test-secret-key-with-at-least-32-characters-long' });
const call = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://localhost${path}`, init), bindings(), ctx);
const hdr = (cookie: string, extra: Record<string, string> = {}) => ({ 'content-type': 'application/json', cookie, ...extra });

async function signed(token: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(bindings().BETTER_AUTH_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token));
  return encodeURIComponent(`${token}.${btoa(String.fromCharCode(...new Uint8Array(sig)))}`);
}
async function seedUser(id: string, role: string, twoFactor = 1) {
  const now = new Date().toISOString(), exp = new Date(Date.now() + 7 * 864e5).toISOString();
  await env.DB!.batch([
    env.DB!.prepare(`INSERT OR REPLACE INTO user (id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled,role) VALUES (?1,?1,?2,1,?3,?3,?4,?5)`).bind(id, `${id}@t.com`, now, twoFactor, role),
    env.DB!.prepare(`INSERT OR REPLACE INTO session (id,expiresAt,token,createdAt,updatedAt,userId) VALUES (?1,?2,?3,?4,?4,?5)`).bind(`s_${id}`, exp, `tok_${id}`, now, id),
  ]);
  return `better-auth.session_token=${await signed(`tok_${id}`)}`;
}
async function seedVendor(tag: string) {
  const vid = `v_${tag}`, ts = new Date().toISOString();
  const cookie = await seedUser(`u_${tag}`, 'vendor', 0);
  await env.DB!.batch([
    env.DB!.prepare(`INSERT INTO vendors(id,owner_name,email,whatsapp,status,source,created_at,updated_at) VALUES (?1,?2,?3,'+2348000000000','active','manual',?4,?4)`).bind(vid, tag, `${tag}@v.com`, ts),
    env.DB!.prepare(`INSERT INTO vendor_profiles(vendor_id,business_name,category,location,extra_fields_json,created_at,updated_at) VALUES (?1,?1,'Wigs','Lagos','{}',?2,?2)`).bind(vid, ts),
    env.DB!.prepare(`INSERT INTO storefronts(id,vendor_id,slug,status,template_key,theme_json,created_at,updated_at) VALUES (?1,?2,?3,'active','standard','{}',?4,?4)`).bind(`sf_${tag}`, vid, `store-${tag}`, ts),
    env.DB!.prepare(`INSERT INTO vendor_memberships(id,vendor_id,user_id,member_role,status,created_at,updated_at) VALUES (?1,?2,?3,'owner','active',?4,?4)`).bind(`m_${tag}`, vid, `u_${tag}`, ts),
    env.DB!.prepare(`INSERT INTO products(id,vendor_id,name,price_minor,currency,availability,created_at,updated_at) VALUES (?1,?2,'Bone straight',5000000,'NGN','available',?3,?3)`).bind(`p_${tag}`, vid, ts),
  ]);
  return { vid, cookie, slug: `store-${tag}`, product: `p_${tag}` };
}
const order = (channel: string, product: string) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ordering_channel: channel, customer_name: 'Ada', customer_phone: '0803', customer_email: 'a@b.com', delivery_address: 'Lagos', items: [{ product_id: product, quantity: 1 }] }) });

describe('Feature entitlements', () => {
  it('Super Admin changes are enforced by the API for that vendor only', async () => {
    const admin = await seedUser('admin_f', 'super_admin');
    const A = await seedVendor('fa'), B = await seedVendor('fb');
    const vh = (v: typeof A) => hdr(v.cookie, { 'X-Vendor-ID': v.vid });

    expect((await call('/api/vendor/products', { headers: vh(A) })).status).toBe(200);
    expect((await call('/api/vendor/customers', { headers: vh(A) })).status).toBe(200);

    const off = await call(`/api/features/vendors/${A.vid}/customers`, { method: 'PUT', headers: hdr(admin), body: JSON.stringify({ value: false, reason: 'test' }) });
    expect(off.status).toBe(200);

    // Direct API call to the disabled feature is refused...
    const blocked = await call('/api/vendor/customers', { headers: vh(A) });
    expect(blocked.status).toBe(403);
    expect(((await blocked.json()) as { error: string }).error).toBe('feature_not_enabled');
    // ...the portal sees it, and vendor B is untouched.
    const feats = (await (await call('/api/vendor/features', { headers: vh(A) })).json()) as { features: Record<string, { enabled: boolean }> };
    expect(feats.features.customers.enabled).toBe(false);
    expect((await call('/api/vendor/customers', { headers: vh(B) })).status).toBe(200);

    // Reset to plan restores access and every change is audited.
    expect((await call(`/api/features/vendors/${A.vid}/customers`, { method: 'DELETE', headers: hdr(admin) })).status).toBe(200);
    expect((await call('/api/vendor/customers', { headers: vh(A) })).status).toBe(200);
    const log = await env.DB!.prepare(`SELECT action FROM vendor_activity_logs WHERE vendor_id=?1 AND target_type='feature' ORDER BY created_at`).bind(A.vid).all<{ action: string }>();
    expect(log.results.map(r => r.action)).toEqual(['vendor.feature_override_set', 'vendor.feature_override_cleared']);
  });

  it('keeps platform admin and vendor boundaries separate and validates input', async () => {
    const admin = await seedUser('admin_g', 'super_admin');
    const support = await seedUser('support_g', 'support');
    const A = await seedVendor('ga');
    const put = (cookie: string, key: string, body: unknown) => call(`/api/features/vendors/${A.vid}/${key}`, { method: 'PUT', headers: hdr(cookie), body: JSON.stringify(body) });
    expect((await put(A.cookie, 'orders', { value: true })).status).toBe(403); // vendor session cannot manage features
    expect((await call(`/api/features/vendors/${A.vid}`, { headers: hdr(A.cookie) })).status).toBe(403);
    expect((await put(support, 'orders', { value: false })).status).toBe(403); // support is read-only
    expect((await call(`/api/features/vendors/${A.vid}`, { headers: hdr(support) })).status).toBe(200);
    expect((await put(admin, 'dashboard', { value: false })).status).toBe(409); // core
    expect((await put(admin, 'nope', { value: true })).status).toBe(404);
    expect((await put(admin, 'orders', { value: 'yes' })).status).toBe(400);
    expect((await put(admin, 'products.limit', { value: 1.5 })).status).toBe(400);
    expect((await call('/api/vendor/features', { headers: hdr(admin, { 'X-Vendor-ID': A.vid }) })).status).toBe(403); // admin session is not a vendor session
  });

  it('enforces ordering channels and storefront for customers, and product limits', async () => {
    const admin = await seedUser('admin_h', 'super_admin');
    const A = await seedVendor('ha');
    // Basic plan: WhatsApp allowed, web checkout not.
    expect((await call(`/api/storefront/${A.slug}/orders`, order('web', A.product))).status).toBe(403);
    expect((await call(`/api/storefront/${A.slug}/orders`, order('whatsapp', A.product))).status).toBe(201);
    // Grant web checkout via override, then turn WhatsApp off.
    await call(`/api/features/vendors/${A.vid}/orders.web_checkout`, { method: 'PUT', headers: hdr(admin), body: JSON.stringify({ value: true }) });
    await call(`/api/features/vendors/${A.vid}/orders.whatsapp`, { method: 'PUT', headers: hdr(admin), body: JSON.stringify({ value: false }) });
    expect((await call(`/api/storefront/${A.slug}/orders`, order('whatsapp', A.product))).status).toBe(403);
    expect((await call(`/api/storefront/${A.slug}/orders`, order('web', A.product))).status).toBe(201);
    // Product limit override applies to creation.
    await call(`/api/features/vendors/${A.vid}/products.limit`, { method: 'PUT', headers: hdr(admin), body: JSON.stringify({ value: 1 }) });
    const create = await call('/api/vendor/products', { method: 'POST', headers: hdr(A.cookie, { 'X-Vendor-ID': A.vid }), body: JSON.stringify({ name: 'Second', price_minor: 100 }) });
    expect(create.status).toBe(403);
    // Disabling the standard storefront hides it from customers.
    await call(`/api/features/vendors/${A.vid}/storefront.standard`, { method: 'PUT', headers: hdr(admin), body: JSON.stringify({ value: false }) });
    expect((await call(`/api/storefront/${A.slug}`)).status).toBe(404);
  });
});
