import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { ROLE_PERMISSIONS } from '@platform/shared';
import type { HealthResponse, MeResponse, ServiceCheck } from '@platform/shared';
import { createAuth } from './auth';
import type { HonoEnv } from './env';
import { requireAdmin } from './middleware';
import { setup } from './setup';

const app = new Hono<HonoEnv>();

app.use('/api/*', secureHeaders());
app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});

async function checkDatabase(db?: D1Database): Promise<ServiceCheck> {
  if (!db) return { configured: false, ok: false };
  try {
    await db.prepare('SELECT 1').first();
    return { configured: true, ok: true };
  } catch {
    return { configured: true, ok: false };
  }
}

async function checkStorage(bucket?: R2Bucket): Promise<ServiceCheck> {
  if (!bucket) return { configured: false, ok: false };
  try {
    await bucket.head('__healthcheck__'); // null for a missing key; throws only if R2 is unreachable
    return { configured: true, ok: true };
  } catch {
    return { configured: true, ok: false };
  }
}

// Public on purpose: it only reports booleans, never error details or secrets.
app.get('/api/health', async (c) => {
  const [database, storage] = await Promise.all([checkDatabase(c.env.DB), checkStorage(c.env.MEDIA)]);
  const body: HealthResponse = {
    status: 'ok',
    service: 'vendor-platform-api',
    time: new Date().toISOString(),
    checks: { database, storage },
  };
  return c.json(body);
});

// Better Auth: sign-in, sign-out, sessions, password reset, two-factor (all under /api/auth/*).
app.on(['GET', 'POST'], '/api/auth/*', (c) => createAuth(c.env, c.executionCtx).handler(c.req.raw));

// One-time setup (disabled unless SETUP_TOKEN is set).
app.route('/api/setup', setup);

// Who am I? The admin app calls this; it works before 2FA is enrolled so the UI can send the
// person to the 2FA setup screen.
app.get('/api/me', requireAdmin({ allowWithoutTwoFactor: true }), (c) => {
  const user = c.get('admin');
  const body: MeResponse = { user, permissions: [...ROLE_PERMISSIONS[user.role]] };
  return c.json(body);
});

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal_error' }, 500);
});

export default app;
