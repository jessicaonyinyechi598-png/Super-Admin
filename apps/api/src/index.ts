import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { ROLE_PERMISSIONS, type HealthResponse, type MeResponse, type ServiceCheck } from '@platform/shared';
import { AuthConfigError, authConfigProblems, createAuth } from './auth';
import type { HonoEnv } from './env';
import { requireAdmin } from './middleware';
import { featureEnabledForVendor } from './feature-gate';
import { vendorsRoute } from './routes/vendors';
import { vendorReadinessRoute } from './routes/vendor-readiness';
import { adminsRoute } from './routes/admins';
import { productsRoute } from './routes/products';
import { vendorOnboardingRoute } from './routes/vendor-onboarding';
import { vendorRoute } from './routes/vendor';
import { vendorProductsRoute } from './routes/vendor-products';
import { storefrontRoute } from './routes/storefront';
import { publicOrdersRoute, vendorOrdersRoute, vendorCustomersRoute } from './routes/orders';
import { publicPaymentsRoute, vendorPaymentSettingsRoute } from './routes/payments';
import { featuresRoute } from './routes/features';
import { plansRoute, vendorSubscriptionRoute } from './routes/plans';
import { vendorAnalyticsRoute } from './routes/analytics';
import { vendorLibraryRoute } from './routes/vendor-library';
import { setup } from './setup';
import { errText } from './security';

const app = new Hono<HonoEnv>();

app.use('/api/*', secureHeaders());
app.use('/api/storefront/*', async (c, next) => {
  const origin = c.req.header('Origin');
  if (!origin) return next();
  const segments = new URL(c.req.url).pathname.split('/').filter(Boolean);
  const slug = segments[2];
  let allowedOrigin: string | null = null;
  if (c.env.DB && slug === 'payment' && segments[3] === 'verify' && segments[4]) {
    const row = await c.env.DB.prepare(`SELECT i.external_origin FROM payment_transactions pt
      INNER JOIN storefront_integrations i ON i.vendor_id=pt.vendor_id
      WHERE pt.reference=?1 AND i.mode='bespoke' AND i.status='configured'`)
      .bind(segments[4]).first<{ external_origin: string | null }>();
    allowedOrigin = row?.external_origin ?? null;
  } else if (c.env.DB && slug && slug !== 'payment' && slug !== 'resolve') {
    const row = await c.env.DB.prepare(`SELECT i.external_origin FROM storefront_integrations i
      INNER JOIN storefronts s ON s.vendor_id=i.vendor_id
      WHERE s.slug=?1 AND s.status='active' AND i.mode='bespoke' AND i.status='configured'`)
      .bind(slug.toLowerCase()).first<{ external_origin: string | null }>();
    allowedOrigin = row?.external_origin ?? null;
  } else {
    return next();
  }
  if (allowedOrigin && c.env.DB && slug && slug !== 'payment' && slug !== 'resolve') {
    const owner = await c.env.DB.prepare('SELECT vendor_id FROM storefronts WHERE slug=?1').bind(slug.toLowerCase()).first<{ vendor_id: string }>();
    if (owner && !await featureEnabledForVendor(c.env.DB, owner.vendor_id, 'storefront.bespoke')) allowedOrigin = null;
  }
  if (origin !== allowedOrigin) {
    if (c.req.method === 'OPTIONS') return c.json({ error: 'origin_not_allowed' }, 403);
    return next();
  }
  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': allowedOrigin!,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
      'Vary': 'Origin',
    } });
  }
  await next();
  c.header('Access-Control-Allow-Origin', allowedOrigin!);
  c.header('Vary', 'Origin');
});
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
    await bucket.head('__healthcheck__');
    return { configured: true, ok: true };
  } catch {
    return { configured: true, ok: false };
  }
}

const REQUIRED_TABLES = ['user', 'session', 'account', 'verification', 'twoFactor', 'login_events'];

async function checkSchema(db?: D1Database): Promise<{ ok: boolean; missing: string[] }> {
  if (!db) return { ok: false, missing: ['(no DB binding)'] };
  try {
    const list = REQUIRED_TABLES.map((t) => `'${t}'`).join(',');
    const { results } = await db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name IN (${list})`)
      .all<{ name: string }>();
    const have = new Set((results ?? []).map((r) => r.name));
    const missing = REQUIRED_TABLES.filter((t) => !have.has(t));
    return { ok: missing.length === 0, missing };
  } catch {
    return { ok: false, missing: ['(schema query failed)'] };
  }
}

app.get('/api/health', async (c) => {
  const [database, storage, schema] = await Promise.all([
    checkDatabase(c.env.DB),
    checkStorage(c.env.MEDIA),
    checkSchema(c.env.DB),
  ]);
  const body: HealthResponse = {
    status: 'ok',
    service: 'vendor-platform-api',
    time: new Date().toISOString(),
    checks: { database, storage },
  };
  const problems = authConfigProblems(c.env);
  const auth = { ok: !problems.some((p) => p !== 'BASE_URL_INVALID'), problems };
  return c.json({ ...body, auth, schema });
});

app.on(['GET', 'POST'], '/api/auth/*', (c) => createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]).handler(c.req.raw));
app.route('/api/setup', setup);
app.route('/api/vendors', vendorReadinessRoute);
app.route('/api/vendors', vendorsRoute);
app.route('/api/admins', adminsRoute);
app.route('/api/products', productsRoute);
app.route('/api/vendor-onboarding', vendorOnboardingRoute);
app.route('/api/vendor', vendorRoute);
app.route('/api/vendor/products', vendorProductsRoute);
app.route('/api/storefront', storefrontRoute);
app.route('/api/storefront', publicOrdersRoute);
app.route('/api/vendor/orders', vendorOrdersRoute);
app.route('/api/vendor/customers', vendorCustomersRoute);
app.route('/api/vendor/payments', vendorPaymentSettingsRoute);
app.route('/api/plans', plansRoute);
app.route('/api/features', featuresRoute);
app.route('/api/vendor/subscription', vendorSubscriptionRoute);
app.route('/api/vendor/analytics', vendorAnalyticsRoute);
app.route('/api/vendor/library', vendorLibraryRoute);
app.route('/api/storefront', publicPaymentsRoute);

app.get('/api/me', requireAdmin({ allowWithoutTwoFactor: true }), (c) => {
  const user = c.get('admin');
  const body: MeResponse = { user, permissions: [...ROLE_PERMISSIONS[user.role]] };
  return c.json(body);
});

app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  const e = err instanceof Error ? err : new Error(String(err));
  console.error(`[api-error] ${c.req.method} ${new URL(c.req.url).pathname} -> ${errText(e)}`);
  if (e.cause) console.error(`[api-error] cause -> ${errText(e.cause)}`);
  if (e.stack) console.error(e.stack);
  if (e instanceof AuthConfigError) return c.json({ error: 'auth_unavailable', code: e.code }, 503);
  return c.json({ error: 'internal_error' }, 500);
});

export default app;
