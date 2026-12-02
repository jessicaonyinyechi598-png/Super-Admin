import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import type { HealthResponse, ServiceCheck } from '@platform/shared';

// Bindings are declared in wrangler.jsonc. They are optional here so the health
// endpoint can report a missing binding instead of crashing.
type Bindings = {
  DB?: D1Database;
  MEDIA?: R2Bucket;
};

const app = new Hono<{ Bindings: Bindings }>();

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
    // head() on a missing key returns null; it only throws if R2 is unreachable.
    await bucket.head('__healthcheck__');
    return { configured: true, ok: true };
  } catch {
    return { configured: true, ok: false };
  }
}

// Public on purpose: it only reports booleans, never error details or secrets.
app.get('/api/health', async (c) => {
  const [database, storage] = await Promise.all([
    checkDatabase(c.env.DB),
    checkStorage(c.env.MEDIA),
  ]);
  const body: HealthResponse = {
    status: 'ok',
    service: 'vendor-platform-api',
    time: new Date().toISOString(),
    checks: { database, storage },
  };
  return c.json(body);
});

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal_error' }, 500);
});

export default app;
