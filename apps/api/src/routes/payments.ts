import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireVendor } from '../middleware';
import { featureEnabledForVendor, requireFeature } from '../feature-gate';

const now = () => new Date().toISOString();
const makeId = () => crypto.randomUUID();
const enc = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const dec = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));

async function encryptionKey(env: HonoEnv['Bindings']) {
  if (!env.PAYMENT_ENCRYPTION_KEY) throw new Error('payment_encryption_key_missing');
  const raw = dec(env.PAYMENT_ENCRYPTION_KEY);
  if (raw.length !== 32) throw new Error('payment_encryption_key_invalid');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function encryptSecret(env: HonoEnv['Bindings'], value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(env);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  return `${enc(iv)}.${enc(new Uint8Array(cipher))}`;
}
async function decryptSecret(env: HonoEnv['Bindings'], value: string) {
  const [ivText, cipherText] = value.split('.');
  if (!ivText || !cipherText) throw new Error('encrypted_secret_invalid');
  const key = await encryptionKey(env);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dec(ivText) }, key, dec(cipherText));
  return new TextDecoder().decode(plain);
}
async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

type PaystackVerify = { status: boolean; data?: { status?: string; reference?: string; amount?: number; currency?: string; id?: number; paid_at?: string | null } };
async function verifyAndApply(db: D1Database, env: HonoEnv['Bindings'], reference: string) {
  const tx = await db.prepare(`SELECT pt.*, vps.secret_key_ciphertext FROM payment_transactions pt
    JOIN vendor_payment_settings vps ON vps.vendor_id=pt.vendor_id
    WHERE pt.reference=?1 LIMIT 1`).bind(reference).first<Record<string, unknown>>();
  if (!tx) return { ok: false as const, error: 'payment_not_found' };
  if (tx.status === 'success') return { ok: true as const, alreadyPaid: true, orderId: tx.order_id as string };
  const secret = await decryptSecret(env, String(tx.secret_key_ciphertext));
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${secret}`, Accept: 'application/json' } });
  if (!response.ok) return { ok: false as const, error: 'provider_verification_failed' };
  const payload = await response.json() as PaystackVerify;
  const data = payload.data;
  if (!payload.status || !data || data.reference !== reference || data.status !== 'success') {
    await db.prepare(`UPDATE payment_transactions SET status='failed',provider_response_json=?1,updated_at=?2 WHERE reference=?3 AND status<>'success'`)
      .bind(JSON.stringify(payload).slice(0, 12000), now(), reference).run();
    return { ok: false as const, error: 'payment_not_successful' };
  }
  if (Number(data.amount) !== Number(tx.amount_minor) || data.currency !== tx.currency) {
    await db.prepare(`UPDATE payment_transactions SET status='failed',provider_response_json=?1,updated_at=?2 WHERE reference=?3 AND status<>'success'`)
      .bind(JSON.stringify(payload).slice(0, 12000), now(), reference).run();
    return { ok: false as const, error: 'payment_amount_or_currency_mismatch' };
  }
  const ts = now();
  await db.batch([
    db.prepare(`UPDATE payment_transactions SET status='success',provider_transaction_id=?1,paid_at=?2,provider_response_json=?3,updated_at=?2 WHERE reference=?4 AND status<>'success'`)
      .bind(data.id == null ? null : String(data.id), data.paid_at ?? ts, JSON.stringify(payload).slice(0, 12000), reference),
    db.prepare(`UPDATE orders SET payment_status='paid',updated_at=?1 WHERE id=?2 AND vendor_id=?3 AND payment_status IN ('pending','failed')`)
      .bind(ts, tx.order_id, tx.vendor_id),
  ]);
  return { ok: true as const, alreadyPaid: false, orderId: tx.order_id as string };
}

export const vendorPaymentSettingsRoute = new Hono<HonoEnv>();
vendorPaymentSettingsRoute.use('*', requireVendor(), requireFeature('orders.web_checkout'));
vendorPaymentSettingsRoute.get('/paystack', async c => {
  const actor = c.get('vendor');
  const row = await c.env.DB!.prepare(`SELECT mode,enabled,updated_at FROM vendor_payment_settings WHERE vendor_id=?1`).bind(actor.vendorId).first<{mode:string;enabled:number;updated_at:string}>();
  return c.json({ configured: Boolean(row), mode: row?.mode ?? null, enabled: Boolean(row?.enabled), updated_at: row?.updated_at ?? null });
});
vendorPaymentSettingsRoute.put('/paystack', async c => {
  const actor = c.get('vendor');
  if (actor.memberRole !== 'owner') return c.json({ error: 'owner_required' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const secret = typeof body.secret_key === 'string' ? body.secret_key.trim() : '';
  const webhook = typeof body.webhook_secret === 'string' ? body.webhook_secret.trim() : '';
  const mode = body.mode;
  if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(secret)) return c.json({ error: 'valid_paystack_secret_key_required' }, 400);
  if (mode !== 'test' && mode !== 'live') return c.json({ error: 'invalid_payment_mode' }, 400);
  if ((mode === 'test') !== secret.startsWith('sk_test_')) return c.json({ error: 'key_mode_mismatch' }, 400);
  if (webhook && !webhook.startsWith('whsec_')) return c.json({ error: 'invalid_webhook_signing_secret' }, 400);
  let secretCipher: string, webhookCipher: string | null = null;
  try { secretCipher = await encryptSecret(c.env, secret); if (webhook) webhookCipher = await encryptSecret(c.env, webhook); }
  catch (e) { return c.json({ error: e instanceof Error ? e.message : 'payment_encryption_unavailable' }, 503); }
  const ts = now();
  await c.env.DB!.prepare(`INSERT INTO vendor_payment_settings(vendor_id,provider,secret_key_ciphertext,webhook_secret_ciphertext,mode,enabled,created_at,updated_at)
    VALUES(?1,'paystack',?2,?3,?4,1,?5,?5)
    ON CONFLICT(vendor_id) DO UPDATE SET secret_key_ciphertext=excluded.secret_key_ciphertext,
    webhook_secret_ciphertext=COALESCE(excluded.webhook_secret_ciphertext,vendor_payment_settings.webhook_secret_ciphertext),
    mode=excluded.mode,enabled=1,updated_at=excluded.updated_at`)
    .bind(actor.vendorId, secretCipher, webhookCipher, mode, ts).run();
  return c.json({ success: true, configured: true, mode, enabled: true });
});

export const publicPaymentsRoute = new Hono<HonoEnv>();
publicPaymentsRoute.post('/:slug/orders/:orderId/paystack/initialize', async c => {
  const db = c.env.DB!;
  const slug = c.req.param('slug').toLowerCase();
  const orderId = c.req.param('orderId');
  const body = await c.req.json().catch(() => null) as { payment_token?: unknown } | null;
  if (!body || typeof body.payment_token !== 'string' || body.payment_token.length < 32 || body.payment_token.length > 200) return c.json({ error: 'payment_access_token_required' }, 401);
  const tokenHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.payment_token));
  const hash = [...new Uint8Array(tokenHash)].map(b => b.toString(16).padStart(2,'0')).join('');
  const order = await db.prepare(`SELECT o.*,s.slug FROM orders o JOIN storefronts s ON s.vendor_id=o.vendor_id
    JOIN vendors v ON v.id=o.vendor_id WHERE o.id=?1 AND o.payment_token_hash=?2 AND s.slug=?3
    AND s.status='active' AND v.status='active' AND v.archived_at IS NULL`)
    .bind(orderId, hash, slug).first<Record<string, unknown>>();
  if (!order) return c.json({ error: 'order_not_found' }, 404);
  if (order.ordering_channel !== 'web') return c.json({ error: 'online_payment_not_available_for_whatsapp_orders' }, 409);
  if (!await featureEnabledForVendor(db, String(order.vendor_id), 'orders.web_checkout')) return c.json({ error: 'ordering_channel_unavailable' }, 403);
  if (order.payment_status === 'paid') return c.json({ error: 'order_already_paid' }, 409);
  if (typeof order.customer_email !== 'string' || !order.customer_email.includes('@')) return c.json({ error: 'customer_email_required_for_online_payment' }, 400);
  const settings = await db.prepare(`SELECT secret_key_ciphertext,mode FROM vendor_payment_settings WHERE vendor_id=?1 AND enabled=1`).bind(order.vendor_id).first<{secret_key_ciphertext:string;mode:string}>();
  if (!settings) return c.json({ error: 'vendor_online_payments_not_configured' }, 409);
  const existing = await db.prepare(`SELECT reference,authorization_url,status FROM payment_transactions WHERE order_id=?1 AND vendor_id=?2 AND status IN ('initialized','pending') ORDER BY created_at DESC LIMIT 1`).bind(orderId, order.vendor_id).first<{reference:string;authorization_url:string|null;status:string}>();
  if (existing?.authorization_url) return c.json({ authorization_url: existing.authorization_url, reference: existing.reference, status: existing.status });
  const reference = `VP-${Date.now()}-${crypto.randomUUID().replace(/-/g,'').slice(0,16)}`;
  const ts = now();
  await db.prepare(`INSERT INTO payment_transactions(id,vendor_id,order_id,reference,amount_minor,currency,status,created_at,updated_at)
    VALUES(?1,?2,?3,?4,?5,?6,'initialized',?7,?7)`)
    .bind(makeId(), order.vendor_id, orderId, reference, order.total_minor, order.currency, ts).run();
  let secret: string;
  try { secret = await decryptSecret(c.env, settings.secret_key_ciphertext); }
  catch { return c.json({ error: 'payment_configuration_unavailable' }, 503); }
  const integration = await db.prepare(`SELECT mode,external_origin FROM storefront_integrations WHERE vendor_id=?1`)
    .bind(order.vendor_id).first<{ mode: string; external_origin: string | null }>();
  const callbackOrigin = integration?.mode === 'bespoke' && integration.external_origin
    ? integration.external_origin
    : new URL(c.req.url).origin;
  const callbackUrl = integration?.mode === 'bespoke' && integration.external_origin
    ? new URL('/', callbackOrigin)
    : new URL(`/s/${encodeURIComponent(slug as string)}`, callbackOrigin);
  callbackUrl.searchParams.set('payment_reference', reference);
  const response = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: order.customer_email, amount: order.total_minor, currency: order.currency, reference, callback_url: callbackUrl.toString(), metadata: { order_id: orderId, order_number: order.order_number } }),
  });
  const payload = await response.json().catch(() => null) as {status?:boolean;message?:string;data?:{authorization_url?:string;reference?:string}} | null;
  if (!response.ok || !payload?.status || !payload.data?.authorization_url || payload.data.reference !== reference) {
    await db.prepare(`UPDATE payment_transactions SET status='failed',provider_response_json=?1,updated_at=?2 WHERE reference=?3`).bind(JSON.stringify(payload ?? {}).slice(0,12000), now(), reference).run();
    return c.json({ error: 'payment_initialization_failed', message: payload?.message ?? 'Paystack could not initialize this payment' }, 502);
  }
  await db.prepare(`UPDATE payment_transactions SET status='pending',authorization_url=?1,updated_at=?2 WHERE reference=?3`).bind(payload.data.authorization_url, now(), reference).run();
  return c.json({ authorization_url: payload.data.authorization_url, reference, mode: settings.mode });
});

publicPaymentsRoute.get('/payment/verify/:reference', async c => {
  const reference = c.req.param('reference');
  if (!/^[A-Za-z0-9.=-]{8,100}$/.test(reference)) return c.json({ error: 'invalid_payment_reference' }, 400);
  const result = await verifyAndApply(c.env.DB!, c.env, reference);
  if (!result.ok) return c.json({ error: result.error }, 409);
  const order = await c.env.DB!.prepare('SELECT order_number,payment_status FROM orders WHERE id=?1').bind(result.orderId).first<{order_number:string;payment_status:string}>();
  return c.json({ verified: true, already_paid: result.alreadyPaid, order_number: order?.order_number, payment_status: order?.payment_status });
});

publicPaymentsRoute.post('/payment/paystack/webhook', async c => {
  const raw = await c.req.text();
  if (raw.length > 256_000) return c.json({ error: 'payload_too_large' }, 413);
  let event: {event?:string;data?:{reference?:string}};
  try { event = JSON.parse(raw); } catch { return c.json({ error: 'invalid_json' }, 400); }
  const reference = event.data?.reference;
  if (!reference || event.event !== 'charge.success') return c.json({ received: true });
  const tx = await c.env.DB!.prepare(`SELECT pt.vendor_id,vps.secret_key_ciphertext,vps.webhook_secret_ciphertext
    FROM payment_transactions pt JOIN vendor_payment_settings vps ON vps.vendor_id=pt.vendor_id WHERE pt.reference=?1`)
    .bind(reference).first<{vendor_id:string;secret_key_ciphertext:string;webhook_secret_ciphertext:string|null}>();
  if (!tx) return c.json({ received: true });
  const signature = c.req.header('Paystack-Signature');
  const legacy = c.req.header('x-paystack-signature');
  let valid = false;
  if (signature && tx.webhook_secret_ciphertext) {
    try {
      const webhookSecret = await decryptSecret(c.env, tx.webhook_secret_ciphertext);
      const parts = signature.split(','); const timestamp = parts.find(x => x.startsWith('t='))?.slice(2);
      const signatures = parts.filter(x => x.startsWith('v1=')).map(x => x.slice(3).split(':').pop() ?? '');
      const seconds = Number(timestamp);
      if (Number.isFinite(seconds) && Math.abs(Date.now()/1000-seconds) <= 300) {
        const expected = await hmacHex(webhookSecret, `${timestamp}.${raw}`);
        valid = signatures.some(value => safeEqual(value, expected));
      }
    } catch { valid = false; }
  } else if (legacy) {
    try { const secret = await decryptSecret(c.env, tx.secret_key_ciphertext); valid = safeEqual(legacy, await hmacHex(secret, raw)); } catch { valid = false; }
  }
  if (!valid) return c.json({ error: 'invalid_webhook_signature' }, 401);
  const result = await verifyAndApply(c.env.DB!, c.env, reference);
  return c.json({ received: true, verified: result.ok });
});
