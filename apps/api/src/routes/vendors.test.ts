import { env } from 'cloudflare:test';
import { describe, it, expect, beforeEach } from 'vitest';
import app from '../index';
import type { Bindings } from '../env';

const testCtx = {
  waitUntil: (_p: Promise<unknown>) => {},
  passThroughOnException: () => {},
  props: {},
} as unknown as ExecutionContext;

function testBindings(): Bindings {
  return {
    ...(env as Bindings),
    ENVIRONMENT: 'development',
    BETTER_AUTH_SECRET:
      (env as Bindings).BETTER_AUTH_SECRET ||
      'test-secret-key-with-at-least-32-characters-long',
  };
}

async function signCookieValue(token: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
  return encodeURIComponent(`${token}.${sigB64}`);
}

async function seedAdminCookie(
  id: string,
  email: string,
  role: 'super_admin' | 'admin' | 'support',
) {
  const b = testBindings();
  const token = `tok_${id}`;
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  await env.DB!.batch([
    env.DB!.prepare(
      `INSERT OR REPLACE INTO user (id, name, email, emailVerified, createdAt, updatedAt, twoFactorEnabled, role)
       VALUES (?1, ?2, ?3, 1, ?4, ?4, 1, ?5)`,
    ).bind(id, email.split('@')[0], email, now, role),
    env.DB!.prepare(
      `INSERT OR REPLACE INTO session (id, expiresAt, token, createdAt, updatedAt, userId)
       VALUES (?1, ?2, ?3, ?4, ?4, ?5)`,
    ).bind(`sess_${id}`, expires, token, now, id),
  ]);
  const signed = await signCookieValue(token, b.BETTER_AUTH_SECRET!);
  return `better-auth.session_token=${signed}`;
}

function req(path: string, init: RequestInit = {}) {
  return app.fetch(new Request(`http://localhost${path}`, init), testBindings(), testCtx);
}

describe('Vendor Management API', () => {
  beforeEach(async () => {
    await env.DB!.exec(`
      DELETE FROM vendor_activity_logs;
      DELETE FROM vendor_internal_notes;
      DELETE FROM vendor_status_history;
      DELETE FROM vendor_memberships;
      DELETE FROM vendor_profiles;
      DELETE FROM vendors;
      DELETE FROM session;
      DELETE FROM user;
    `);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const res = await req('/api/vendors');
    expect(res.status).toBe(401);
  });

  it('validates input and prevents duplicate vendor email', async () => {
    const cookie = await seedAdminCookie('u_val', 'val@test.com', 'super_admin');
    const headers = {
      'content-type': 'application/json',
      cookie,
    };

    const badRes = await req('/api/vendors', {
      method: 'POST',
      headers,
      body: JSON.stringify({ owner_name: '', email: 'not-an-email' }),
    });
    expect(badRes.status).toBe(400);

    const payload = {
      owner_name: 'Chioma Eze',
      email: 'chioma@glam.ng',
      business_name: 'Glam Crowns',
      category: 'Hair',
      location: 'Abuja',
      status: 'pending',
    };

    const first = await req('/api/vendors', { method: 'POST', headers, body: JSON.stringify(payload) });
    expect(first.status).toBe(201);

    const dup = await req('/api/vendors', { method: 'POST', headers, body: JSON.stringify(payload) });
    expect(dup.status).toBe(409);
  });

  it('allows admin to create, list, filter, update status, archive, restore, and view activity', async () => {
    const cookie = await seedAdminCookie('u_admin', 'admin@test.com', 'admin');
    const headers = {
      'content-type': 'application/json',
      cookie,
    };

    const createRes = await req('/api/vendors', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        owner_name: 'Amaka Obi',
        email: 'amaka@hairstudio.ng',
        business_name: 'Amaka Luxury Hair',
        category: 'Hair',
        location: 'Lagos',
        status: 'active',
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { vendor: { id: string } };
    const vendorId = created.vendor.id;

    const suspendRes = await req(`/api/vendors/${vendorId}/status`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ status: 'suspended', reason: 'Policy review' }),
    });
    expect(suspendRes.status).toBe(200);

    const noteRes = await req(`/api/vendors/${vendorId}/notes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ body: 'Verified vendor payment terms' }),
    });
    expect(noteRes.status).toBe(201);

    const archiveRes = await req(`/api/vendors/${vendorId}/archive`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Inactive seasonal vendor' }),
    });
    expect(archiveRes.status).toBe(200);

    const listRes = await req('/api/vendors', { headers: { cookie } });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { vendors: unknown[] };
    expect(listJson.vendors.length).toBe(0);

    const detailArchived = await req(`/api/vendors/${vendorId}`, { headers: { cookie } });
    expect(detailArchived.status).toBe(200);
    const archivedJson = (await detailArchived.json()) as { vendor: { archived_at: string | null } };
    expect(archivedJson.vendor.archived_at).toBeTruthy();

    const archivedList = await req('/api/vendors?includeArchived=true', { headers: { cookie } });
    const archivedListJson = (await archivedList.json()) as { vendors: unknown[] };
    expect(archivedListJson.vendors.length).toBe(1);

    const missing = await req('/api/vendors/does-not-exist', { headers: { cookie } });
    expect(missing.status).toBe(404);

    const restoreRes = await req(`/api/vendors/${vendorId}/restore`, { method: 'POST', headers });
    expect(restoreRes.status).toBe(200);

    const listAfterRestore = await req('/api/vendors?q=amaka', { headers: { cookie } });
    const restoredJson = (await listAfterRestore.json()) as { vendors: unknown[] };
    expect(restoredJson.vendors.length).toBe(1);

    const activityRes = await req(`/api/vendors/${vendorId}/activity`, { headers: { cookie } });
    expect(activityRes.status).toBe(200);
    const activityJson = (await activityRes.json()) as { activity: unknown[] };
    expect(activityJson.activity.length).toBeGreaterThanOrEqual(4);
  });

  it('allows support to view vendors and notes but blocks note creation', async () => {
    const adminCookie = await seedAdminCookie('u_adm2', 'adm2@test.com', 'admin');
    const supportCookie = await seedAdminCookie('u_sup', 'sup@test.com', 'support');

    const createRes = await req('/api/vendors', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({
        owner_name: 'Tunde Bello',
        email: 'tunde@fashion.ng',
        business_name: 'Bello Fits',
      }),
    });
    const { vendor } = (await createRes.json()) as { vendor: { id: string } };

    const viewNotesRes = await req(`/api/vendors/${vendor.id}/notes`, {
      headers: { cookie: supportCookie },
    });
    expect(viewNotesRes.status).toBe(200);

    const forbiddenNoteRes = await req(`/api/vendors/${vendor.id}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: supportCookie },
      body: JSON.stringify({ body: 'Support trying to write note' }),
    });
    expect(forbiddenNoteRes.status).toBe(403);
  });
});
