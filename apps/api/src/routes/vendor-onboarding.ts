import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireAdmin, requirePermission } from '../middleware';
import { createAuth } from '../auth';
import { MIN_PASSWORD_LENGTH } from '@platform/shared';
import { sendEmail } from '../mailer';

export const vendorOnboardingRoute = new Hono<HonoEnv>();

function storefrontSlug(name: string, id: string): string {
  const base = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'store';
  return `${base}-${id.replace(/-/g, '').slice(0, 6)}`;
}
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const now = () => new Date().toISOString();
const clean = (v: unknown, max = 180) => typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null;

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}


// Invitation lookup exposes only the minimum information needed to display an
// acceptance screen. It does not create an account, consume the token, or grant access.
vendorOnboardingRoute.post('/invitations/validate', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as { token?: unknown } | null;
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  if (token.length < 32 || token.length > 256) return c.json({ error: 'invalid_invitation' }, 400);
  const tokenHash = await sha256(token);
  const invitation = await db.prepare(`SELECT i.id, i.email, i.vendor_id, i.expires_at, v.owner_name,
      p.business_name
    FROM vendor_invitations i
    LEFT JOIN vendors v ON v.id = i.vendor_id
    LEFT JOIN vendor_profiles p ON p.vendor_id = i.vendor_id
    WHERE i.token_hash = ?1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL
      AND i.expires_at > ?2`).bind(tokenHash, now()).first<Record<string, unknown>>();
  if (!invitation) return c.json({ error: 'invitation_invalid_or_expired' }, 404);
  return c.json({ invitation: { email: invitation.email, business_name: invitation.business_name ?? null,
    owner_name: invitation.owner_name ?? null, expires_at: invitation.expires_at } });
});

// Invitation acceptance provisions a vendor-only identity. The invitation itself is the
// email possession proof; no public Better Auth sign-up route is enabled.
vendorOnboardingRoute.post('/invitations/accept', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as { token?: unknown; name?: unknown; password?: unknown } | null;
  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const name = clean(body?.name, 160);
  const password = typeof body?.password === 'string' ? body.password : '';
  if (token.length < 32 || token.length > 256) return c.json({ error: 'invalid_invitation' }, 400);
  if (!name) return c.json({ error: 'invalid_name' }, 400);
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 128) {
    return c.json({ error: 'invalid_password', message: `Password must be ${MIN_PASSWORD_LENGTH}–128 characters.` }, 400);
  }

  const ts = now();
  const tokenHash = await sha256(token);
  const invitation = await db.prepare(`SELECT id, email, vendor_id FROM vendor_invitations
    WHERE token_hash = ?1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?2`)
    .bind(tokenHash, ts).first<{ id: string; email: string; vendor_id: string | null }>();
  if (!invitation || !invitation.vendor_id) return c.json({ error: 'invitation_invalid_or_expired' }, 404);
  const vendor = await db.prepare('SELECT id, status FROM vendors WHERE id = ?1 AND archived_at IS NULL')
    .bind(invitation.vendor_id).first<{ id: string; status: string }>();
  if (!vendor) return c.json({ error: 'vendor_not_found' }, 404);

  const existing = await db.prepare('SELECT id FROM user WHERE email = ?1 COLLATE NOCASE')
    .bind(invitation.email).first<{ id: string }>();
  if (existing) return c.json({ error: 'account_already_exists_contact_support' }, 409);
  const hasOwner = await db.prepare(`SELECT id FROM vendor_memberships WHERE vendor_id = ?1 AND member_role = 'owner' AND status = 'active' LIMIT 1`)
    .bind(vendor.id).first();
  if (hasOwner) return c.json({ error: 'vendor_already_has_owner' }, 409);

  // Claim first to prevent two simultaneous requests from consuming the same invitation.
  const claim = await db.prepare(`UPDATE vendor_invitations SET accepted_at = ?1
    WHERE id = ?2 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?1`)
    .bind(ts, invitation.id).run();
  if (!claim.meta.changes) return c.json({ error: 'invitation_already_used' }, 409);

  let createdUserId: string | null = null;
  let authContext: any = null;
  try {
    const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
    authContext = await auth.$context as any;
    const passwordHash: string = await authContext.password.hash(password);
    const user = await authContext.internalAdapter.createUser({
      email: invitation.email,
      name,
      emailVerified: true, // invitation was delivered to and claimed by this email address
      role: 'vendor', // deliberately excluded from ADMIN_ROLES / platform admin middleware
    });
    createdUserId = user.id;
    await authContext.internalAdapter.linkAccount({
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: passwordHash,
    });
    await db.prepare(`INSERT INTO vendor_memberships
      (id, vendor_id, user_id, member_role, status, invited_by, created_at, updated_at)
      VALUES (?1, ?2, ?3, 'owner', 'active', ?4, ?5, ?5)`)
      .bind(crypto.randomUUID(), vendor.id, user.id,
        (await db.prepare('SELECT invited_by FROM vendor_invitations WHERE id = ?1').bind(invitation.id).first<{ invited_by: string }>())?.invited_by ?? null,
        ts).run();
    await db.prepare(`INSERT INTO vendor_activity_logs (id, actor_id, actor_role, action, vendor_id, target_type, target_id, metadata_json, created_at)
      VALUES (?1, ?2, 'vendor', 'vendor.invitation_accepted', ?3, 'vendor_invitation', ?4, '{}', ?5)`)
      .bind(crypto.randomUUID(), user.id, vendor.id, invitation.id, ts).run().catch((e) => console.error('Activity log failed', e));
    return c.json({ account: { id: user.id, email: invitation.email, account_type: 'vendor' },
      membership: { vendor_id: vendor.id, role: 'owner', status: 'active' },
      vendor_status: vendor.status }, 201);
  } catch (error) {
    // Remove a partially provisioned identity before restoring the token for a safe retry.
    if (createdUserId && authContext?.internalAdapter?.deleteUser) {
      try { await authContext.internalAdapter.deleteUser(createdUserId); } catch (cleanupError) { console.error('Vendor account cleanup failed', cleanupError); }
    }
    // Restore the token if provisioning failed; no half-completed invitation is left consumed.
    await db.prepare('UPDATE vendor_invitations SET accepted_at = NULL WHERE id = ?1 AND accepted_at = ?2')
      .bind(invitation.id, ts).run();
    console.error('Vendor invitation provisioning failed', error);
    return c.json({ error: 'account_provisioning_failed' }, 500);
  }
});

// Admin review is the only path that converts an application into a vendor record.
// Account creation and membership activation remain separate, explicit steps.
vendorOnboardingRoute.post('/applications/:id/review', requireAdmin(), requirePermission('vendors.edit'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as { decision?: unknown; note?: unknown } | null;
  if (!body || !['approve', 'reject', 'under_review'].includes(String(body.decision))) {
    return c.json({ error: 'invalid_review_decision' }, 400);
  }
  const application = await db.prepare('SELECT * FROM vendor_applications WHERE id = ?1').bind(c.req.param('id')).first<Record<string, unknown>>();
  if (!application) return c.json({ error: 'application_not_found' }, 404);
  if (application.converted_vendor_id) return c.json({ error: 'application_already_converted', vendor_id: application.converted_vendor_id }, 409);
  if (['rejected', 'withdrawn'].includes(String(application.status))) return c.json({ error: 'application_not_reviewable' }, 409);
  const decision = String(body.decision);
  const note = clean(body.note, 2000);
  const ts = now();
  const admin = c.get('admin');
  if (decision !== 'approve') {
    await db.prepare(`UPDATE vendor_applications SET status = ?1, reviewed_by = ?2, reviewed_at = ?3,
      review_note = ?4, updated_at = ?3 WHERE id = ?5 AND converted_vendor_id IS NULL`)
      .bind(decision === 'reject' ? 'rejected' : 'under_review', admin.id, ts, note, application.id).run();
    return c.json({ application: { id: application.id, status: decision === 'reject' ? 'rejected' : 'under_review' } });
  }
  const existing = await db.prepare('SELECT id FROM vendors WHERE email = ?1').bind(application.email).first<{id:string}>();
  if (existing) return c.json({ error: 'vendor_email_exists', vendor_id: existing.id }, 409);
  const vendorId = crypto.randomUUID();
  const historyId = crypto.randomUUID();
  await db.batch([
    db.prepare(`INSERT INTO vendors (id, owner_name, email, phone, whatsapp, status, source, created_by, updated_by, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, 'pending', 'self', ?6, ?6, ?7, ?7)`)
      .bind(vendorId, application.owner_name, application.email, application.phone ?? null, application.whatsapp ?? null, admin.id, ts),
    db.prepare(`INSERT INTO vendor_profiles (vendor_id, business_name, category, instagram, location, extra_fields_json, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, '{}', ?6, ?6)`)
      .bind(vendorId, application.business_name, application.category ?? null, application.instagram ?? null, application.location ?? null, ts),
    db.prepare(`INSERT INTO vendor_status_history (id, vendor_id, from_status, to_status, reason, changed_by, created_at)
      VALUES (?1, ?2, NULL, 'pending', 'Approved vendor application; account setup pending', ?3, ?4)`)
      .bind(historyId, vendorId, admin.id, ts),
    db.prepare(`INSERT INTO storefronts (id, vendor_id, slug, status, template_key, theme_json, created_at, updated_at)
      VALUES (?1, ?2, ?3, 'draft', 'standard', '{}', ?4, ?4)`)
      .bind(crypto.randomUUID(), vendorId, storefrontSlug(String(application.business_name), vendorId), ts),
    db.prepare(`UPDATE vendor_applications SET status = 'approved', reviewed_by = ?1, reviewed_at = ?2,
      review_note = ?3, converted_vendor_id = ?4, updated_at = ?2 WHERE id = ?5 AND converted_vendor_id IS NULL`)
      .bind(admin.id, ts, note, vendorId, application.id),
  ]);
  return c.json({ application: { id: application.id, status: 'approved' }, vendor: { id: vendorId, status: 'pending' } }, 201);
});

// Public application intake is deliberately separate from Better Auth sign-up.
// It creates no user/session and cannot activate a vendor account.
vendorOnboardingRoute.post('/applications', async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const setting = await db.prepare("SELECT value FROM platform_settings WHERE key = 'vendor_public_registration_enabled'").first<{ value: string }>();
  if (setting?.value !== 'true') return c.json({ error: 'public_registration_disabled' }, 403);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);
  const ownerName = clean(body.owner_name, 160);
  const email = clean(body.email, 200)?.toLowerCase();
  const businessName = clean(body.business_name, 180);
  if (!ownerName) return c.json({ error: 'invalid_owner_name' }, 400);
  if (!email || !emailPattern.test(email)) return c.json({ error: 'invalid_email' }, 400);
  if (!businessName) return c.json({ error: 'invalid_business_name' }, 400);
  const existingVendor = await db.prepare('SELECT id FROM vendors WHERE email = ?1').bind(email).first();
  if (existingVendor) return c.json({ error: 'vendor_email_exists' }, 409);
  const duplicate = await db.prepare("SELECT id FROM vendor_applications WHERE email = ?1 AND status IN ('submitted','under_review','approved')").bind(email).first();
  if (duplicate) return c.json({ error: 'application_already_exists' }, 409);
  const id = crypto.randomUUID();
  const ts = now();
  await db.prepare(`INSERT INTO vendor_applications
    (id, owner_name, email, phone, whatsapp, business_name, category, instagram, location, message, source, status, created_at, updated_at)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'public', 'submitted', ?11, ?11)`)
    .bind(id, ownerName, email, clean(body.phone, 40), clean(body.whatsapp, 40), businessName,
      clean(body.category, 100), clean(body.instagram, 200), clean(body.location, 160), clean(body.message, 2000), ts).run();
  return c.json({ application: { id, status: 'submitted' } }, 201);
});

vendorOnboardingRoute.get('/settings', requireAdmin(), requirePermission('settings.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const rows = await db.prepare("SELECT key, value, updated_at FROM platform_settings WHERE key IN ('vendor_public_registration_enabled','vendor_application_approval_required')").all<{key:string;value:string;updated_at:string}>();
  return c.json({ settings: Object.fromEntries((rows.results ?? []).map((r) => [r.key, r.value === 'true'])) });
});

vendorOnboardingRoute.patch('/settings/public-registration', requireAdmin(), requirePermission('settings.manage'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as { enabled?: unknown } | null;
  if (!body || typeof body.enabled !== 'boolean') return c.json({ error: 'enabled_boolean_required' }, 400);
  const ts = now();
  await db.prepare(`INSERT INTO platform_settings(key,value,updated_by,updated_at) VALUES('vendor_public_registration_enabled',?1,?2,?3)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
    .bind(String(body.enabled), c.get('admin').id, ts).run();
  return c.json({ public_registration_enabled: body.enabled, updated_at: ts });
});

vendorOnboardingRoute.get('/applications', requireAdmin(), requirePermission('vendors.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const status = c.req.query('status');
  const rows = status
    ? await db.prepare('SELECT * FROM vendor_applications WHERE status = ?1 ORDER BY created_at DESC').bind(status).all()
    : await db.prepare('SELECT * FROM vendor_applications ORDER BY created_at DESC').all();
  return c.json({ applications: rows.results ?? [] });
});

const appOrigin = (env: { APP_URL?: string; BETTER_AUTH_URL?: string }, requestUrl: string): string =>
  (env.APP_URL || env.BETTER_AUTH_URL || new URL(requestUrl).origin).replace(/\/+$/, '');

// Super Admin: list invitations for a vendor. Never returns the token or its hash.
vendorOnboardingRoute.get('/invitations', requireAdmin(), requirePermission('vendors.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const vendorId = clean(c.req.query('vendor_id'), 80);
  if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const rows = await db.prepare(`SELECT id, email, vendor_id, expires_at, accepted_at, revoked_at, created_at,
      sent_at, delivery_method, send_error
    FROM vendor_invitations WHERE vendor_id = ?1 ORDER BY created_at DESC LIMIT 50`).bind(vendorId)
    .all<Record<string, unknown>>();
  const ts = now();
  const invitations = (rows.results ?? []).map((r) => ({
    ...r,
    status: r.accepted_at ? 'accepted' : r.revoked_at ? 'revoked' : String(r.expires_at) <= ts ? 'expired' : 'pending',
  }));
  return c.json({ invitations });
});

// Issuing an invitation revokes any earlier unused one for the same vendor (so there is only
// ever one live link per vendor), stores only the token hash, and returns the link once.
vendorOnboardingRoute.post('/invitations', requireAdmin(), requirePermission('vendors.create'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const body = await c.req.json().catch(() => null) as Record<string, unknown> | null;
  const email = clean(body?.email, 200)?.toLowerCase();
  if (!email || !emailPattern.test(email)) return c.json({ error: 'invalid_email' }, 400);
  const vendorId = clean(body?.vendor_id, 80);
  if (!vendorId) return c.json({ error: 'vendor_id_required' }, 400);
  const vendor = await db.prepare(`SELECT v.id, v.owner_name, p.business_name FROM vendors v
    LEFT JOIN vendor_profiles p ON p.vendor_id = v.id WHERE v.id = ?1 AND v.archived_at IS NULL`)
    .bind(vendorId).first<{ id: string; owner_name: string; business_name: string | null }>();
  if (!vendor) return c.json({ error: 'vendor_not_found' }, 404);

  const owner = await db.prepare(`SELECT id FROM vendor_memberships WHERE vendor_id = ?1 AND member_role = 'owner' AND status = 'active' LIMIT 1`)
    .bind(vendorId).first();
  if (owner) return c.json({ error: 'vendor_already_has_owner' }, 409);
  const existingUser = await db.prepare('SELECT id FROM user WHERE email = ?1 COLLATE NOCASE').bind(email).first();
  if (existingUser) return c.json({ error: 'account_already_exists_contact_support' }, 409);

  const token = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll('-', '')}`;
  const tokenHash = await sha256(token);
  const id = crypto.randomUUID();
  const createdAt = now();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const admin = c.get('admin');
  await db.batch([
    db.prepare('UPDATE vendor_invitations SET revoked_at = ?1 WHERE vendor_id = ?2 AND accepted_at IS NULL AND revoked_at IS NULL')
      .bind(createdAt, vendorId),
    db.prepare(`INSERT INTO vendor_invitations(id,email,token_hash,vendor_id,invited_by,expires_at,created_at)
      VALUES(?1,?2,?3,?4,?5,?6,?7)`).bind(id, email, tokenHash, vendorId, admin.id, expiresAt, createdAt),
  ]);

  const acceptUrl = `${appOrigin(c.env, c.req.url)}/accept-invitation#token=${token}`;
  const business = vendor.business_name || 'your business';
  const sent = await sendEmail(c.env, {
    to: email,
    subject: `Activate your ${business} Vendor Portal account`,
    text: `Hello ${vendor.owner_name},\n\nYour Vendor Portal for ${business} is ready. Use this link to choose a password and activate your account. It expires in 7 days and can only be used once.\n\n${acceptUrl}\n\nIf you were not expecting this, you can ignore this email.`,
  }).catch((error) => { console.error('Invitation email failed', error); return false; });

  const deliveryMethod = sent ? 'email' : 'manual_link';
  await db.prepare('UPDATE vendor_invitations SET sent_at = ?1, delivery_method = ?2, send_error = ?3 WHERE id = ?4')
    .bind(sent ? now() : null, sent ? 'email' : null, sent ? null : 'email_not_delivered', id).run();
  await db.prepare(`INSERT INTO vendor_activity_logs (id, actor_id, actor_role, action, vendor_id, target_type, target_id, metadata_json, created_at)
    VALUES (?1, ?2, ?3, 'vendor.invitation_created', ?4, 'vendor_invitation', ?5, ?6, ?7)`)
    .bind(crypto.randomUUID(), admin.id, admin.role, vendorId, id, JSON.stringify({ email, email_delivered: sent }), createdAt).run();

  // The accept link is returned once so Super Admin can send it by WhatsApp if email is not configured.
  return c.json({ invitation: { id, email, vendor_id: vendorId, expires_at: expiresAt, email_delivered: sent, delivery_method: deliveryMethod },
    accept_url: acceptUrl, token }, 201);
});

vendorOnboardingRoute.post('/invitations/:id/revoke', requireAdmin(), requirePermission('vendors.create'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const result = await db.prepare('UPDATE vendor_invitations SET revoked_at = ?1 WHERE id = ?2 AND accepted_at IS NULL AND revoked_at IS NULL')
    .bind(now(), c.req.param('id')).run();
  if (!result.meta.changes) return c.json({ error: 'invitation_not_found_or_inactive' }, 404);
  return c.json({ revoked: true });
});
