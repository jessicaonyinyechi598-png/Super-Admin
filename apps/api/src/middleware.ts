import { createMiddleware } from 'hono/factory';
import { can, isAdminRole, type Permission } from '@platform/shared';
import { createAuth } from './auth';
import type { HonoEnv } from './env';

interface AdminOptions {
  /** Let a signed-in admin through before 2FA is enrolled (only /api/me needs this). */
  allowWithoutTwoFactor?: boolean;
}

/**
 * Every protected API route starts here. The front end hides things too, but this is the
 * check that actually counts (brief 16.5): valid session, admin role, and 2FA enrolled.
 */
export const requireAdmin = (opts: AdminOptions = {}) =>
  createMiddleware<HonoEnv>(async (c, next) => {
    const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: 'unauthorized' }, 401);

    const u = session.user as typeof session.user & { role?: unknown; twoFactorEnabled?: boolean | null };
    if (!isAdminRole(u.role)) return c.json({ error: 'forbidden' }, 403);

    const twoFactorEnabled = Boolean(u.twoFactorEnabled);
    const need2fa = c.env.REQUIRE_2FA !== 'false';
    if (need2fa && !twoFactorEnabled && !opts.allowWithoutTwoFactor) {
      return c.json({ error: 'two_factor_required' }, 403);
    }

    c.set('admin', { id: u.id, email: u.email, name: u.name, role: u.role, twoFactorEnabled });
    await next();
  });

/** Use after requireAdmin(): `app.get('/api/vendors', requireAdmin(), requirePermission('vendors.view'), ...)` */
export const requirePermission = (permission: Permission) =>
  createMiddleware<HonoEnv>(async (c, next) => {
    if (!can(c.get('admin').role, permission)) return c.json({ error: 'forbidden' }, 403);
    await next();
  });


/**
 * Resolve vendor access from the authenticated Better Auth session plus an active
 * membership. X-Vendor-ID only selects among memberships; it never grants access.
 */
export const requireVendor = () =>
  createMiddleware<HonoEnv>(async (c, next) => {
    const db = c.env.DB;
    if (!db) return c.json({ error: 'database_unavailable' }, 500);

    const auth = createAuth(c.env, c.executionCtx as unknown as Parameters<typeof createAuth>[1]);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: 'unauthorized' }, 401);

    const user = session.user as typeof session.user & { role?: unknown };
    if (user.role !== 'vendor') return c.json({ error: 'vendor_account_required' }, 403);

    const requestedVendorId = c.req.header('X-Vendor-ID')?.trim();
    if (!requestedVendorId || requestedVendorId.length > 80) {
      return c.json({ error: 'vendor_context_required' }, 400);
    }

    const membership = await db.prepare(`SELECT m.vendor_id, m.member_role, m.status AS membership_status,
        v.status AS vendor_status, v.archived_at
      FROM vendor_memberships m
      INNER JOIN vendors v ON v.id = m.vendor_id
      WHERE m.user_id = ?1 AND m.vendor_id = ?2
      LIMIT 1`).bind(user.id, requestedVendorId).first<{
        vendor_id: string;
        member_role: 'owner' | 'manager' | 'staff';
        membership_status: string;
        vendor_status: string;
        archived_at: string | null;
      }>();

    if (!membership || membership.membership_status !== 'active' || membership.archived_at) {
      return c.json({ error: 'vendor_membership_not_found' }, 403);
    }
    if (['suspended', 'rejected'].includes(membership.vendor_status)) {
      return c.json({ error: 'vendor_access_unavailable', vendor_status: membership.vendor_status }, 403);
    }

    c.set('vendor', {
      userId: user.id,
      email: user.email,
      name: user.name,
      vendorId: membership.vendor_id,
      vendorStatus: membership.vendor_status,
      memberRole: membership.member_role,
    });
    await next();
  });
