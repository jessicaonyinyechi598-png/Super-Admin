import { Hono } from 'hono';
import { getMigrations } from 'better-auth/db/migration';
import { MIN_PASSWORD_LENGTH } from '@platform/shared';
import { createAuth } from './auth';
import type { HonoEnv } from './env';

/**
 * One-time setup routes. They exist only while SETUP_TOKEN is set, require that token in a
 * header, and create-admin refuses to run once any admin exists. After the first Super Admin
 * is created, remove SETUP_TOKEN (see docs/AUTH.md).
 */
export const setup = new Hono<HonoEnv>();

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  return x.length === y.length && crypto.subtle.timingSafeEqual(x, y);
}

setup.use('*', async (c, next) => {
  const token = c.env.SETUP_TOKEN;
  if (!token || token.length < 24) return c.json({ error: 'not_found' }, 404);
  if (!safeEqual(c.req.header('x-setup-token') ?? '', token)) return c.json({ error: 'forbidden' }, 403);
  await next();
});

// Creates/updates Better Auth's own tables (user, session, account, verification, twoFactor).
// Safe to run repeatedly.
setup.post('/migrate', async (c) => {
  const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
  const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
  await runMigrations();
  return c.json({
    ok: true,
    tablesCreated: toBeCreated.map((t) => t.table),
    tablesChanged: toBeAdded.map((t) => t.table),
  });
});

setup.post('/create-admin', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { email?: string; name?: string; password?: string } | null;
  const email = body?.email?.trim().toLowerCase() ?? '';
  const name = body?.name?.trim() ?? '';
  const password = body?.password ?? '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return c.json({ error: 'invalid_email' }, 400);
  if (name.length < 2) return c.json({ error: 'invalid_name' }, 400);
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 128) {
    return c.json({ error: 'invalid_password', message: `Password must be ${MIN_PASSWORD_LENGTH}–128 characters.` }, 400);
  }

  const db = c.env.DB;
  if (!db) return c.json({ error: 'no_database' }, 500);
  const existing = await db
    .prepare("SELECT COUNT(*) AS n FROM user WHERE role IN ('super_admin','admin','support')")
    .first<{ n: number }>();
  if ((existing?.n ?? 0) > 0) return c.json({ error: 'admin_exists' }, 409);

  const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
  const ctx = (await auth.$context) as any; // internal adapter: not part of the typed public API
  const hash: string = await ctx.password.hash(password);
  const user = await ctx.internalAdapter.createUser({
    email,
    name,
    emailVerified: true, // created by the owner, so no verification email is needed
    role: 'super_admin',
  });
  await ctx.internalAdapter.linkAccount({
    userId: user.id,
    providerId: 'credential',
    accountId: user.id,
    password: hash,
  });
  return c.json({ ok: true, email, role: 'super_admin' }, 201);
});

// ===== TEMPORARY BOOTSTRAP: delete this whole block (and the /setup page) after your first sign-in =====
// Creates the first account ONLY while the `user` table is empty. It sits behind the same SETUP_TOKEN
// gate as every route above, and the email is fixed here so a leaked token cannot create another address.
// Goes through Better Auth's own context, so the password hash and `account` row match its exact format.
// It does not touch `disableSignUp`: public sign-up (/api/auth/sign-up/email) stays closed.
const BOOTSTRAP_EMAIL = 'jessicaegbune1@gmail.com';

setup.post('/bootstrap-admin', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'no_database' }, 500);

  const body = (await c.req.json().catch(() => null)) as { name?: string; password?: string } | null;
  const name = body?.name?.trim() || 'Jessica';
  const password = body?.password ?? '';
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 128) {
    return c.json({ error: 'invalid_password', message: `Password must be ${MIN_PASSWORD_LENGTH}–128 characters.` }, 400);
  }

  let users: number;
  try {
    users = (await db.prepare('SELECT COUNT(*) AS n FROM user').first<{ n: number }>())?.n ?? 0;
  } catch {
    return c.json({ error: 'auth_tables_missing', message: 'Run "Prepare auth tables" first.' }, 409);
  }
  if (users > 0) return c.json({ error: 'users_exist', message: 'The user table is not empty. Nothing was created.' }, 409);

  let createdUserId: string | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ctx: any = null;
  try {
    const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
    ctx = await auth.$context;
    const hash: string = await ctx.password.hash(password);
    const user = await ctx.internalAdapter.createUser({
      email: BOOTSTRAP_EMAIL,
      name,
      emailVerified: true,
      role: 'super_admin',
      twoFactorEnabled: false,
    });
    createdUserId = user.id;
    await ctx.internalAdapter.linkAccount({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: hash,
    });
    return c.json({ ok: true, email: BOOTSTRAP_EMAIL, role: 'super_admin', twoFactorEnabled: false }, 201);
  } catch (e) {
    // Do not leave a half-made user behind: it would block a retry (the table must be empty).
    if (createdUserId && ctx?.internalAdapter?.deleteUser) {
      try { await ctx.internalAdapter.deleteUser(createdUserId); } catch (cleanup) { console.error('Bootstrap cleanup failed', cleanup); }
    }
    throw e; // app.onError logs the readable message and returns a 500
  }
});
// ===== END TEMPORARY BOOTSTRAP =====
