import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../index';
import type { Bindings } from '../env';

const ctx = { waitUntil: (_p: Promise<unknown>) => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
function bindings(): Bindings {
  return { ...(env as Bindings), ENVIRONMENT: 'development', BETTER_AUTH_SECRET: (env as Bindings).BETTER_AUTH_SECRET || 'test-secret-key-with-at-least-32-characters-long' };
}
async function cookieFor(id: string, role: 'super_admin'|'admin'|'support') {
  const secret = bindings().BETTER_AUTH_SECRET!;
  const token = `admin-token-${id}`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'}, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(token));
  const encoded = btoa(String.fromCharCode(...new Uint8Array(sig)));
  const now = new Date().toISOString();
  await env.DB!.batch([
    env.DB!.prepare(`INSERT OR REPLACE INTO user (id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled,role) VALUES (?1,?2,?3,1,?4,?4,1,?5)`).bind(id,id,`${id}@test.local`,now,role),
    env.DB!.prepare(`INSERT OR REPLACE INTO session (id,expiresAt,token,createdAt,updatedAt,userId) VALUES (?1,?2,?3,?4,?4,?5)`).bind(`session-${id}`,new Date(Date.now()+86400000).toISOString(),token,now,id),
  ]);
  return `better-auth.session_token=${encodeURIComponent(`${token}.${encoded}`)}`;
}
function request(path: string, init: RequestInit = {}) {
  return app.fetch(new Request(`http://localhost${path}`, init), bindings(), ctx);
}

describe('Admin management API', () => {
  beforeEach(async () => {
    await env.DB!.exec('DELETE FROM admin_role_history; DELETE FROM session; DELETE FROM user;');
  });

  it('requires an authenticated admin', async () => {
    expect((await request('/api/admins')).status).toBe(401);
  });

  it('lists admins and the code-defined role matrix', async () => {
    const cookie = await cookieFor('root1', 'super_admin');
    const headers = { cookie };
    const admins = await request('/api/admins', { headers });
    expect(admins.status).toBe(200);
    expect(((await admins.json()) as {admins: unknown[]}).admins).toHaveLength(1);
    const roles = await request('/api/admins/roles', { headers });
    expect(roles.status).toBe(200);
    expect(((await roles.json()) as {roles: unknown[]}).roles).toHaveLength(3);
  });

  it('allows a super admin to change a role and records history', async () => {
    const cookie = await cookieFor('root2', 'super_admin');
    await cookieFor('staff1', 'support');
    const response = await request('/api/admins/staff1/role', {
      method: 'PATCH', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'admin', reason: 'Expanded responsibilities' }),
    });
    expect(response.status).toBe(200);
    const history = await request('/api/admins/staff1/role-history', { headers: { cookie } });
    const historyBody = await history.json() as {history: Array<{previous_role:string;new_role:string;reason:string}>};
    expect(historyBody.history).toHaveLength(1);
    expect(historyBody.history[0].previous_role).toBe('support');
    expect(historyBody.history[0].new_role).toBe('admin');
    expect(historyBody.history[0].reason).toBe('Expanded responsibilities');
  });

  it('rejects invalid and unchanged role assignments', async () => {
    const cookie = await cookieFor('root-invalid', 'super_admin');
    const invalid = await request('/api/admins/root-invalid/role', {
      method: 'PATCH', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'owner' }),
    });
    expect(invalid.status).toBe(400);
    const unchanged = await request('/api/admins/root-invalid/role', {
      method: 'PATCH', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'super_admin' }),
    });
    expect(unchanged.status).toBe(409);
  });

  it('keeps non-platform users out of the admin directory', async () => {
    const cookie = await cookieFor('root-list', 'super_admin');
    const now = new Date().toISOString();
    await env.DB!.prepare(`INSERT INTO user (id,name,email,emailVerified,createdAt,updatedAt,twoFactorEnabled,role) VALUES ('customer1','Customer','customer@test.local',1,?1,?1,0,'customer')`).bind(now).run();
    const response = await request('/api/admins', { headers: { cookie } });
    const body = await response.json() as { admins: Array<{ id: string }> };
    expect(response.status).toBe(200);
    expect(body.admins.some((item) => item.id === 'customer1')).toBe(false);
  });

  it('allows admins to view roles but keeps support read restrictions', async () => {
    const supportCookie = await cookieFor('support-view', 'support');
    expect((await request('/api/admins', { headers: { cookie: supportCookie } })).status).toBe(403);
    expect((await request('/api/admins/roles', { headers: { cookie: supportCookie } })).status).toBe(403);
    const adminCookie = await cookieFor('admin-view', 'admin');
    expect((await request('/api/admins', { headers: { cookie: adminCookie } })).status).toBe(200);
    expect((await request('/api/admins/roles', { headers: { cookie: adminCookie } })).status).toBe(200);
  });

  it('blocks support role changes and prevents removing the last super admin', async () => {
    const supportCookie = await cookieFor('support1', 'support');
    const denied = await request('/api/admins/support1/role', {
      method: 'PATCH', headers: { cookie: supportCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'admin' }),
    });
    expect(denied.status).toBe(403);

    const rootCookie = await cookieFor('root3', 'super_admin');
    const lastRoot = await request('/api/admins/root3/role', {
      method: 'PATCH', headers: { cookie: rootCookie, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'admin' }),
    });
    expect(lastRoot.status).toBe(409);
  });
});
