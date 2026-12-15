/**
 * End-to-end API tests for the vendor onboarding journey with two separate vendors.
 *
 * STATUS: written against the existing vitest-pool-workers setup but NOT YET EXECUTED in the
 * environment where this was authored (no node_modules / network). Run `npm test -w @platform/api`
 * after `npm install` and treat any failure here as a real finding to fix.
 */
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import app from '../index';
import type { Bindings } from '../env';

const ctx = { waitUntil: (_p: Promise<unknown>) => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
const bindings = (): Bindings => ({
  ...(env as Bindings),
  ENVIRONMENT: 'development',
  BETTER_AUTH_SECRET: (env as Bindings).BETTER_AUTH_SECRET || 'test-secret-key-with-at-least-32-characters-long',
});
const call = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://localhost${path}`, init), bindings(), ctx);
const json = (cookie: string | null, body?: unknown, extra: Record<string, string> = {}): RequestInit => ({
  headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...extra },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});

async function signed(token: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(bindings().BETTER_AUTH_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token));
  return encodeURIComponent(`${token}.${btoa(String.fromCharCode(...new Uint8Array(sig)))}`);
}
async function seedSession(id: string, email: string, role: string, twoFactor: number) {
  const now = new Date().toISOString();
  const exp = new Date(Date.now() + 7 * 864e5).toISOString();
  await env.DB!.batch([
    env.DB!.prepare(`INSERT OR REPLACE INTO user (id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled,role) VALUES (?1,?2,?3,1,?4,?4,?5,?6)`).bind(id, email.split('@')[0], email, now, twoFactor, role),
    env.DB!.prepare(`INSERT OR REPLACE INTO session (id,expiresAt,token,createdAt,updatedAt,userId) VALUES (?1,?2,?3,?4,?4,?5)`).bind(`s_${id}`, exp, `tok_${id}`, now, id),
  ]);
  return `better-auth.session_token=${await signed(`tok_${id}`)}`;
}

/** Admin creates a vendor, issues an invitation, vendor accepts and signs in with a real password. */
async function onboardVendor(adminCookie: string, name: string, email: string, whatsapp: string) {
  const created = await call('/api/vendors', { method: 'POST', ...json(adminCookie, { owner_name: `${name} Owner`, email, business_name: name, category: 'Wigs', location: 'Lagos', whatsapp }) });
  expect(created.status).toBe(201);
  const vendorId = ((await created.json()) as { vendor: { id: string } }).vendor.id;
  const inv = await call('/api/vendor-onboarding/invitations', { method: 'POST', ...json(adminCookie, { vendor_id: vendorId, email }) });
  expect(inv.status).toBe(201);
  const { token, accept_url } = (await inv.json()) as { token: string; accept_url: string };
  expect(accept_url).toContain('/accept-invitation#token=');
  const password = `Correct-Horse-${name}-9`;
  const accepted = await call('/api/vendor-onboarding/invitations/accept', { method: 'POST', ...json(null, { token, name: `${name} Owner`, password }) });
  expect(accepted.status).toBe(201);
  const signIn = await call('/api/auth/sign-in/email', { method: 'POST', ...json(null, { email, password }) });
  expect(signIn.status).toBe(200);
  const cookie = (signIn.headers.get('set-cookie') ?? '').split(/,(?=[^;]+=)/).map((c) => c.split(';')[0]).join('; ');
  expect(cookie).toContain('session_token');
  return { vendorId, token, cookie, password };
}

describe('Vendor onboarding journey (two vendors)', () => {
  it('invites, activates, authenticates and isolates two vendors', async () => {
    const adminCookie = await seedSession('adm1', 'admin@platform.test', 'super_admin', 1);

    // --- Vendor A and B complete onboarding independently
    const A = await onboardVendor(adminCookie, 'Alpha Hair', 'owner@alpha.test', '+2348011111111');
    const B = await onboardVendor(adminCookie, 'Beta Hair', 'owner@beta.test', '+2348022222222');

    // --- Invitation is single use; invalid / unknown tokens are rejected
    const replay = await call('/api/vendor-onboarding/invitations/accept', { method: 'POST', ...json(null, { token: A.token, name: 'X', password: 'Another-Long-Pass-1' }) });
    expect(replay.status).toBe(404);
    const validateUsed = await call('/api/vendor-onboarding/invitations/validate', { method: 'POST', ...json(null, { token: A.token }) });
    expect(validateUsed.status).toBe(404);
    const unknown = await call('/api/vendor-onboarding/invitations/validate', { method: 'POST', ...json(null, { token: 'x'.repeat(64) }) });
    expect(unknown.status).toBe(404);
    const tooShort = await call('/api/vendor-onboarding/invitations/validate', { method: 'POST', ...json(null, { token: 'abc' }) });
    expect(tooShort.status).toBe(400);

    // --- Expired and revoked invitations are rejected
    const c = await call('/api/vendors', { method: 'POST', ...json(adminCookie, { owner_name: 'Gamma', email: 'g@gamma.test', business_name: 'Gamma Hair', category: 'Wigs', location: 'Abuja' }) });
    const gammaId = ((await c.json()) as { vendor: { id: string } }).vendor.id;
    const i1 = await call('/api/vendor-onboarding/invitations', { method: 'POST', ...json(adminCookie, { vendor_id: gammaId, email: 'g@gamma.test' }) });
    const first = (await i1.json()) as { token: string; invitation: { id: string } };
    await env.DB!.prepare('UPDATE vendor_invitations SET expires_at = ?1 WHERE id = ?2').bind(new Date(Date.now() - 1000).toISOString(), first.invitation.id).run();
    expect((await call('/api/vendor-onboarding/invitations/validate', { method: 'POST', ...json(null, { token: first.token }) })).status).toBe(404);
    const i2 = await call('/api/vendor-onboarding/invitations', { method: 'POST', ...json(adminCookie, { vendor_id: gammaId, email: 'g@gamma.test' }) });
    const second = (await i2.json()) as { token: string; invitation: { id: string } };
    await call(`/api/vendor-onboarding/invitations/${second.invitation.id}/revoke`, { method: 'POST', ...json(adminCookie) });
    expect((await call('/api/vendor-onboarding/invitations/accept', { method: 'POST', ...json(null, { token: second.token, name: 'G', password: 'Long-Enough-Password-1' }) })).status).toBe(404);

    // --- Re-issuing revokes the earlier unused link
    const i3 = await call('/api/vendor-onboarding/invitations', { method: 'POST', ...json(adminCookie, { vendor_id: gammaId, email: 'g@gamma.test' }) });
    const third = (await i3.json()) as { token: string };
    const i4 = await call('/api/vendor-onboarding/invitations', { method: 'POST', ...json(adminCookie, { vendor_id: gammaId, email: 'g@gamma.test' }) });
    expect(i4.status).toBe(201);
    expect((await call('/api/vendor-onboarding/invitations/validate', { method: 'POST', ...json(null, { token: third.token }) })).status).toBe(404);

    // --- Vendor owners cannot reach Super Admin functionality
    for (const path of ['/api/vendors', '/api/me', '/api/admins', '/api/products', `/api/vendor-onboarding/invitations?vendor_id=${A.vendorId}`, '/api/vendors/onboarding']) {
      const res = await call(path, json(A.cookie));
      expect([401, 403]).toContain(res.status);
    }
    expect((await call('/api/vendor-onboarding/invitations', { method: 'POST', ...json(A.cookie, { vendor_id: B.vendorId, email: 'evil@x.test' }) })).status).toBe(403);
    const vendorUser = await env.DB!.prepare("SELECT role FROM user WHERE email = 'owner@alpha.test'").first<{ role: string }>();
    expect(vendorUser?.role).toBe('vendor');

    // --- Vendor identity: each owner sees only their own membership
    const meA = (await (await call('/api/vendor/me', json(A.cookie))).json()) as { memberships: Array<{ vendor_id: string }> };
    expect(meA.memberships.map((m) => m.vendor_id)).toEqual([A.vendorId]);

    // --- Direct API isolation: A cannot use B's vendor id
    const hdrA = { 'X-Vendor-ID': A.vendorId };
    const forged = await call('/api/vendor/workspace', json(A.cookie, undefined, { 'X-Vendor-ID': B.vendorId }));
    expect(forged.status).toBe(403);
    expect((await call('/api/vendor/workspace', json(null, undefined, hdrA))).status).toBe(401);

    // --- A creates a product; B cannot see/modify it
    const prod = await call('/api/vendor/products', { method: 'POST', ...json(A.cookie, { name: 'Bone straight 18in', price_minor: 5000000, currency: 'NGN', availability: 'available', stock_quantity: 5 }, hdrA) });
    expect(prod.status).toBe(201);
    const productId = ((await prod.json()) as { product: { id: string } }).product.id;
    const hdrB = { 'X-Vendor-ID': B.vendorId };
    const listB = (await (await call('/api/vendor/products', json(B.cookie, undefined, hdrB))).json()) as { products: unknown[] };
    expect(listB.products).toHaveLength(0);
    expect((await call(`/api/vendor/products/${productId}`, { method: 'PATCH', ...json(B.cookie, { name: 'hijacked', price_minor: 1 }, hdrB) })).status).toBe(404);
    expect((await call(`/api/vendor/products/${productId}/archive`, { method: 'POST', ...json(B.cookie, undefined, hdrB) })).status).toBe(404);

    // --- Storefront cannot go live until the readiness rules are met, then the customer journey works
    const slugA = (await env.DB!.prepare('SELECT slug FROM storefronts WHERE vendor_id = ?1').bind(A.vendorId).first<{ slug: string }>())!.slug;
    expect((await call(`/api/storefront/${slugA}`)).status).toBe(404); // draft storefronts are not public
    const blocked = await call(`/api/vendors/${A.vendorId}/storefront-status`, { method: 'POST', ...json(adminCookie, { status: 'active' }) });
    expect(blocked.status).toBe(409); // vendor is still "pending"
    await call(`/api/vendors/${A.vendorId}/status`, { method: 'POST', ...json(adminCookie, { status: 'active', reason: 'onboarding complete' }) });
    const live = await call(`/api/vendors/${A.vendorId}/storefront-status`, { method: 'POST', ...json(adminCookie, { status: 'active' }) });
    expect(live.status).toBe(200);
    expect((await call(`/api/storefront/${slugA}`)).status).toBe(200);
    // B has no product / is pending => cannot go live
    const slugB = (await env.DB!.prepare('SELECT slug FROM storefronts WHERE vendor_id = ?1').bind(B.vendorId).first<{ slug: string }>())!.slug;
    expect((await call(`/api/vendors/${B.vendorId}/storefront-status`, { method: 'POST', ...json(adminCookie, { status: 'active' }) })).status).toBe(409);
    expect((await call(`/api/storefront/${slugB}`)).status).toBe(404);

    // --- Customer places an order; it appears for A only
    const order = await call(`/api/storefront/${slugA}/orders`, { method: 'POST', ...json(null, { ordering_channel: 'whatsapp', customer_name: 'Ada', customer_phone: '08030000000', items: [{ product_id: productId, quantity: 2 }] }) });
    expect(order.status).toBe(201);
    const orderBody = (await order.json()) as { order: { id: string; ordering_channel: string; order_status: string; payment_status: string }; whatsapp_url: string | null };
    expect(orderBody.order).toMatchObject({ ordering_channel: 'whatsapp', order_status: 'pending', payment_status: 'pending' });
    expect(orderBody.whatsapp_url).toContain('wa.me/2348011111111');
    const ordersA = (await (await call('/api/vendor/orders', json(A.cookie, undefined, hdrA))).json()) as { orders: Array<{ id: string }> };
    expect(ordersA.orders.map((o) => o.id)).toContain(orderBody.order.id);
    const ordersB = (await (await call('/api/vendor/orders', json(B.cookie, undefined, hdrB))).json()) as { orders: unknown[] };
    expect(ordersB.orders).toHaveLength(0);
    expect((await call(`/api/vendor/orders/${orderBody.order.id}`, json(B.cookie, undefined, hdrB))).status).toBe(404);
    expect((await call(`/api/vendor/orders/${orderBody.order.id}`, { method: 'PATCH', ...json(B.cookie, { order_status: 'cancelled' }, hdrB) })).status).toBe(404);

    // --- Vendor A manages the order; inventory follows the order lifecycle
    const confirm = await call(`/api/vendor/orders/${orderBody.order.id}`, { method: 'PATCH', ...json(A.cookie, { order_status: 'confirmed' }, hdrA) });
    expect(confirm.status).toBe(200);
    expect((await env.DB!.prepare('SELECT stock_quantity AS s FROM products WHERE id = ?1').bind(productId).first<{ s: number }>())?.s).toBe(3);
    const early = await call(`/api/vendor/orders/${orderBody.order.id}`, { method: 'PATCH', ...json(A.cookie, { order_status: 'processing' }, hdrA) });
    expect(early.status).toBe(200);
    const unpaidComplete = await call(`/api/vendor/orders/${orderBody.order.id}`, { method: 'PATCH', ...json(A.cookie, { order_status: 'completed' }, hdrA) });
    expect(unpaidComplete.status).toBe(409); // payment status is independent and must be settled first
    const paid = await call(`/api/vendor/orders/${orderBody.order.id}`, { method: 'PATCH', ...json(A.cookie, { payment_status: 'offline' }, hdrA) });
    expect(paid.status).toBe(200);

    // --- Onboarding readiness reflects evidence for A and not B
    const readyA = (await (await call(`/api/vendors/${A.vendorId}/onboarding`, json(adminCookie))).json()) as { onboarding: { steps: Array<{ key: string; complete: boolean }>; ready_for_handover: boolean } };
    const stepsA = Object.fromEntries(readyA.onboarding.steps.map((s) => [s.key, s.complete]));
    expect(stepsA).toMatchObject({ business_info: true, invitation_sent: true, account_activated: true, access_verified: true, whatsapp_configured: true, products_uploaded: true, storefront_configured: true, ordering_tested: true });
    expect(readyA.onboarding.ready_for_handover).toBe(true);
    const readyB = (await (await call(`/api/vendors/${B.vendorId}/onboarding`, json(adminCookie))).json()) as { onboarding: { ready_for_handover: boolean } };
    expect(readyB.onboarding.ready_for_handover).toBe(false);
    const overview = (await (await call('/api/vendors/onboarding', json(adminCookie))).json()) as { vendors: Array<{ vendor_id: string }> };
    expect(overview.vendors.map((v) => v.vendor_id)).toEqual(expect.arrayContaining([A.vendorId, B.vendorId]));
  });

  it('keeps public registration disabled and refuses global sign-up', async () => {
    const signup = await call('/api/auth/sign-up/email', { method: 'POST', ...json(null, { email: 'x@y.test', password: 'Long-Enough-Password-1', name: 'X' }) });
    expect(signup.status).toBeGreaterThanOrEqual(400);
    const application = await call('/api/vendor-onboarding/applications', { method: 'POST', ...json(null, { owner_name: 'X', email: 'x@y.test', business_name: 'X' }) });
    expect(application.status).toBe(403);
  });
});
