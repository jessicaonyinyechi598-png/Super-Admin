import { Hono } from 'hono';
import { ADMIN_ROLES, ROLE_PERMISSIONS, type AdminRole } from '@platform/shared';
import { requireAdmin, requirePermission } from '../middleware';
import type { HonoEnv } from '../env';

export const adminsRoute = new Hono<HonoEnv>();

adminsRoute.get('/', requireAdmin(), requirePermission('admins.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const result = await db.prepare(
    `SELECT id, name, email, role, emailVerified AS email_verified,
            twoFactorEnabled AS two_factor_enabled, createdAt AS created_at, updatedAt AS updated_at
     FROM user WHERE role IN ('super_admin', 'admin', 'support') ORDER BY createdAt DESC`
  ).all();
  return c.json({ admins: result.results ?? [] });
});

adminsRoute.get('/roles', requireAdmin(), requirePermission('roles.view'), (c) => {
  return c.json({
    roles: ADMIN_ROLES.map((role) => ({ role, permissions: [...ROLE_PERMISSIONS[role]] })),
  });
});

adminsRoute.patch('/:id/role', requireAdmin(), requirePermission('admins.manage'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const actor = c.get('admin');
  const targetId = c.req.param('id');
  const body = await c.req.json().catch(() => null) as { role?: unknown; reason?: unknown } | null;
  const nextRole = typeof body?.role === 'string' ? body.role : '';
  if (!(ADMIN_ROLES as readonly string[]).includes(nextRole)) return c.json({ error: 'invalid_role' }, 400);
  if (targetId === actor.id && nextRole !== 'super_admin') {
    return c.json({ error: 'cannot_change_own_super_admin_role' }, 409);
  }
  const target = await db.prepare('SELECT id, role FROM user WHERE id = ?1').bind(targetId).first<{id:string;role:string}>();
  if (!target) return c.json({ error: 'admin_not_found' }, 404);
  const prevRole = target.role as AdminRole;
  if (prevRole === nextRole) return c.json({ error: 'role_unchanged' }, 409);

  if (prevRole === 'super_admin' && nextRole !== 'super_admin') {
    const count = await db.prepare("SELECT COUNT(*) AS total FROM user WHERE role = 'super_admin'").first<{total:number}>();
    if ((count?.total ?? 0) <= 1) return c.json({ error: 'cannot_remove_last_super_admin' }, 409);
  }

  const historyId = crypto.randomUUID();
  const now = new Date().toISOString();
  const reason = typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
  await db.batch([
    db.prepare('UPDATE user SET role = ?1, updatedAt = ?2 WHERE id = ?3').bind(nextRole, now, targetId),
    db.prepare(`INSERT INTO admin_role_history
      (id, admin_user_id, previous_role, new_role, changed_by, reason, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`)
      .bind(historyId, targetId, prevRole, nextRole, actor.id, reason, now),
  ]);
  return c.json({ admin_id: targetId, previous_role: prevRole, role: nextRole, changed_at: now });
});

adminsRoute.get('/:id/role-history', requireAdmin(), requirePermission('admins.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);
  const history = await db.prepare(
    `SELECT id, admin_user_id, previous_role, new_role, changed_by, reason, created_at
     FROM admin_role_history WHERE admin_user_id = ?1 ORDER BY created_at DESC`
  ).bind(c.req.param('id')).all();
  return c.json({ history: history.results ?? [] });
});
