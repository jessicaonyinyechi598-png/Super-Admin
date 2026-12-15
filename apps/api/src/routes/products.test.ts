import { env } from 'cloudflare:test';
import { describe, it, expect, beforeEach } from 'vitest';
import app from '../index';
import type { Bindings } from '../env';

const testCtx = { waitUntil: (_p: Promise<unknown>) => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
function testBindings(): Bindings {
  return { ...(env as Bindings), ENVIRONMENT: 'development', BETTER_AUTH_SECRET: (env as Bindings).BETTER_AUTH_SECRET || 'test-secret-key-with-at-least-32-characters-long' };
}
async function signCookieValue(token: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token));
  return encodeURIComponent(`${token}.${btoa(String.fromCharCode(...new Uint8Array(sig)))}`);
}
async function seedAdmin(id: string, role: 'super_admin' | 'admin' | 'support') {
  const now = new Date().toISOString(); const email = `${id}@test.local`; const token = `tok_${id}`;
  await env.DB!.batch([
    env.DB!.prepare(`INSERT OR REPLACE INTO user (id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled,role) VALUES (?1,?2,?3,1,?4,?4,1,?5)`).bind(id, id, email, now, role),
    env.DB!.prepare(`INSERT OR REPLACE INTO session (id,expiresAt,token,createdAt,updatedAt,userId) VALUES (?1,?2,?3,?4,?4,?5)`).bind(`sess_${id}`, new Date(Date.now() + 86400000).toISOString(), token, now, id),
  ]);
  return `better-auth.session_token=${await signCookieValue(token, testBindings().BETTER_AUTH_SECRET!)}`;
}
function req(path: string, init: RequestInit = {}) { return app.fetch(new Request(`http://localhost${path}`, init), testBindings(), testCtx); }
async function seedVendor(id: string, ownerId: string) {
  const now = new Date().toISOString();
  await env.DB!.prepare(`INSERT INTO vendors (id,owner_name,email,status,source,created_by,updated_by,created_at,updated_at) VALUES (?1,?2,?3,'active','manual',?4,?4,?5,?5)`)
    .bind(id, `Owner ${id}`, `${id}@vendor.test`, ownerId, now).run();
}

describe('Business Library API', () => {
  beforeEach(async () => {
    await env.DB!.exec(`DELETE FROM product_media; DELETE FROM media_assets; DELETE FROM products; DELETE FROM product_categories; DELETE FROM vendor_activity_logs; DELETE FROM vendor_internal_notes; DELETE FROM vendor_status_history; DELETE FROM vendor_memberships; DELETE FROM vendor_profiles; DELETE FROM vendors; DELETE FROM session; DELETE FROM user;`);
  });

  it('rejects unauthenticated product requests', async () => {
    expect((await req('/api/products?vendorId=v1')).status).toBe(401);
  });

  it('creates and edits products while enforcing vendor ownership', async () => {
    const cookie = await seedAdmin('library_admin', 'admin');
    await seedVendor('vendor_a', 'library_admin'); await seedVendor('vendor_b', 'library_admin');
    const headers = { cookie, 'content-type': 'application/json' };
    const categoryRes = await req('/api/products/categories', { method: 'POST', headers, body: JSON.stringify({ vendor_id: 'vendor_a', name: 'Wigs' }) });
    expect(categoryRes.status).toBe(201);
    const { category } = await categoryRes.json() as { category: { id: string } };
    const productRes = await req('/api/products', { method: 'POST', headers, body: JSON.stringify({ vendor_id: 'vendor_a', category_id: category.id, name: 'Body Wave 18 inch', price_minor: 12500000, sku: 'BW18' }) });
    expect(productRes.status).toBe(201);
    const { product } = await productRes.json() as { product: { id: string; price_minor: number } };
    expect(product.price_minor).toBe(12500000);
    const crossVendorRes = await req('/api/products', { method: 'POST', headers, body: JSON.stringify({ vendor_id: 'vendor_b', category_id: category.id, name: 'Should not attach' }) });
    expect(crossVendorRes.status).toBe(400);
    const updateRes = await req(`/api/products/${product.id}`, { method: 'PATCH', headers, body: JSON.stringify({ vendor_id: 'vendor_a', name: 'Body Wave 20 inch', availability: 'sold_out' }) });
    expect(updateRes.status).toBe(200);
    const updated = await updateRes.json() as { product: { name: string; availability: string } };
    expect(updated.product.name).toBe('Body Wave 20 inch'); expect(updated.product.availability).toBe('sold_out');
    const wrongVendorUpdate = await req(`/api/products/${product.id}`, { method: 'PATCH', headers, body: JSON.stringify({ vendor_id: 'vendor_b', name: 'Hijack attempt' }) });
    expect(wrongVendorUpdate.status).toBe(404);
  });

  it('keeps product creation read-only for support users', async () => {
    const adminCookie = await seedAdmin('library_owner', 'admin');
    const supportCookie = await seedAdmin('library_support', 'support');
    await seedVendor('vendor_support_test', 'library_owner');
    const res = await req('/api/products', { method: 'POST', headers: { cookie: supportCookie, 'content-type': 'application/json' }, body: JSON.stringify({ vendor_id: 'vendor_support_test', name: 'Blocked product' }) });
    expect(res.status).toBe(403); expect(adminCookie).toBeTruthy();
  });
});
