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
