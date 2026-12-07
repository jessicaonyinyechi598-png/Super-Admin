import { Hono } from 'hono';
import { VENDOR_STATUSES, type VendorStatus } from '@platform/shared';
import type { HonoEnv } from '../env';
import { requireAdmin, requirePermission } from '../middleware';

export const vendorsRoute = new Hono<HonoEnv>();

const VALID_STATUS_SET = new Set<string>(VENDOR_STATUSES);

function nowIso(): string {
  return new Date().toISOString();
}

function isNonEmptyString(val: unknown, maxLen = 200): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.trim().length <= maxLen;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function logVendorActivity(
  db: D1Database,
  params: {
    actorId: string | null;
    actorRole: string | null;
    action: string;
    vendorId: string | null;
    targetType: string;
    targetId: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  const id = crypto.randomUUID();
  const createdAt = nowIso();
  const safeMeta = JSON.stringify(params.metadata ?? {});
  await db
    .prepare(
      `INSERT INTO vendor_activity_logs
        (id, actor_id, actor_role, action, vendor_id, target_type, target_id, metadata_json, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
    .bind(
      id,
      params.actorId,
      params.actorRole,
      params.action,
      params.vendorId,
      params.targetType,
      params.targetId,
      safeMeta,
      createdAt,
    )
    .run();
}

async function findActiveVendor(db: D1Database, vendorId: string) {
  return db
    .prepare(`SELECT * FROM vendors WHERE id = ?1 AND archived_at IS NULL`)
    .bind(vendorId)
    .first<Record<string, unknown>>();
}

async function findAnyVendor(db: D1Database, vendorId: string) {
  return db
    .prepare(`SELECT * FROM vendors WHERE id = ?1`)
    .bind(vendorId)
    .first<Record<string, unknown>>();
}

vendorsRoute.get('/', requireAdmin(), requirePermission('vendors.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const q = (c.req.query('q') ?? '').trim();
  const status = (c.req.query('status') ?? '').trim();
  const category = (c.req.query('category') ?? '').trim();
  const includeArchived = c.req.query('includeArchived') === 'true';

  if (status && !VALID_STATUS_SET.has(status)) {
    return c.json({ error: 'invalid_status' }, 400);
  }

  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (!includeArchived) {
    clauses.push('v.archived_at IS NULL');
  }
  if (status) {
    clauses.push(`v.status = ?${binds.length + 1}`);
    binds.push(status);
  }
  if (category) {
    clauses.push(`LOWER(COALESCE(p.category, '')) = LOWER(?${binds.length + 1})`);
    binds.push(category);
  }
  if (q) {
    const pattern = `%${escapeLike(q.toLowerCase())}%`;
    const idx = binds.length + 1;
    clauses.push(
      `(LOWER(v.owner_name) LIKE ?${idx} ESCAPE '\\' OR LOWER(v.email) LIKE ?${idx} ESCAPE '\\' OR LOWER(COALESCE(p.business_name, '')) LIKE ?${idx} ESCAPE '\\' OR LOWER(COALESCE(v.whatsapp, '')) LIKE ?${idx} ESCAPE '\\')`,
    );
    binds.push(pattern);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const result = await db
    .prepare(
      `SELECT v.*, p.business_name, p.category, p.instagram, p.location
       FROM vendors v
       LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
       ${whereSql}
       ORDER BY v.created_at DESC`,
    )
    .bind(...binds)
    .all();

  return c.json({ vendors: result.results ?? [] });
});

vendorsRoute.post('/', requireAdmin(), requirePermission('vendors.create'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);

  const ownerName = typeof body.owner_name === 'string' ? body.owner_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const businessName = typeof body.business_name === 'string' ? body.business_name.trim() : '';
  const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;
  const whatsapp = typeof body.whatsapp === 'string' && body.whatsapp.trim() ? body.whatsapp.trim() : null;
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : null;
  const instagram = typeof body.instagram === 'string' && body.instagram.trim() ? body.instagram.trim() : null;
  const location = typeof body.location === 'string' && body.location.trim() ? body.location.trim() : null;
  const requestedStatus = typeof body.status === 'string' && body.status.trim() ? body.status.trim() : 'pending';

  if (!isNonEmptyString(ownerName, 160)) return c.json({ error: 'invalid_owner_name' }, 400);
  if (!email || !isValidEmail(email) || email.length > 200) return c.json({ error: 'invalid_email' }, 400);
  if (!isNonEmptyString(businessName, 180)) return c.json({ error: 'invalid_business_name' }, 400);
  if (!VALID_STATUS_SET.has(requestedStatus)) return c.json({ error: 'invalid_status' }, 400);

  const existing = await db.prepare(`SELECT id FROM vendors WHERE email = ?1`).bind(email).first();
  if (existing) return c.json({ error: 'vendor_email_exists' }, 409);

  const vendorId = crypto.randomUUID();
  const historyId = crypto.randomUUID();
  const ts = nowIso();

  await db.batch([
    db
      .prepare(
        `INSERT INTO vendors
          (id, owner_name, email, phone, whatsapp, status, source, archived_at, archived_by, archive_reason, created_by, updated_by, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'manual', NULL, NULL, NULL, ?7, ?7, ?8, ?8)`,
      )
      .bind(vendorId, ownerName, email, phone, whatsapp, requestedStatus, admin.id, ts),
    db
      .prepare(
        `INSERT INTO vendor_profiles
          (vendor_id, business_name, category, instagram, location, extra_fields_json, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, '{}', ?6, ?6)`,
      )
      .bind(vendorId, businessName, category, instagram, location, ts),
    db
      .prepare(
        `INSERT INTO vendor_status_history
          (id, vendor_id, from_status, to_status, reason, changed_by, created_at)
         VALUES (?1, ?2, NULL, ?3, 'Initial vendor creation', ?4, ?5)`,
      )
      .bind(historyId, vendorId, requestedStatus, admin.id, ts),
  ]);

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor.created',
    vendorId,
    targetType: 'vendor',
    targetId: vendorId,
    metadata: { email, business_name: businessName, status: requestedStatus },
  });

  const created = await db
    .prepare(
      `SELECT v.*, p.business_name, p.category, p.instagram, p.location
       FROM vendors v
       LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
       WHERE v.id = ?1`,
    )
    .bind(vendorId)
    .first();

  return c.json({ vendor: created }, 201);
});

vendorsRoute.get('/:id', requireAdmin(), requirePermission('vendors.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const vendorId = c.req.param('id');
  const vendor = await db
    .prepare(
      `SELECT v.*, p.business_name, p.category, p.instagram, p.location, p.extra_fields_json
       FROM vendors v
       LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
       WHERE v.id = ?1 AND v.archived_at IS NULL`,
    )
    .bind(vendorId)
    .first();

  if (!vendor) return c.json({ error: 'vendor_not_found' }, 404);

  const [memberships, statusHistory] = await Promise.all([
    db
      .prepare(
        `SELECT id, vendor_id, user_id, member_role, status, invited_by, created_at, updated_at
         FROM vendor_memberships WHERE vendor_id = ?1 ORDER BY created_at ASC`,
      )
      .bind(vendorId)
      .all(),
    db
      .prepare(
        `SELECT id, vendor_id, from_status, to_status, reason, changed_by, created_at
         FROM vendor_status_history WHERE vendor_id = ?1 ORDER BY created_at DESC`,
      )
      .bind(vendorId)
      .all(),
  ]);

  return c.json({
    vendor,
    memberships: memberships.results ?? [],
    status_history: statusHistory.results ?? [],
  });
});

vendorsRoute.patch('/:id', requireAdmin(), requirePermission('vendors.edit'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const existing = await findActiveVendor(db, vendorId);
  if (!existing) return c.json({ error: 'vendor_not_found' }, 404);

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);

  const ownerName =
    body.owner_name !== undefined
      ? typeof body.owner_name === 'string' && body.owner_name.trim()
        ? body.owner_name.trim()
        : null
      : String(existing.owner_name);
  if (!ownerName || ownerName.length > 160) return c.json({ error: 'invalid_owner_name' }, 400);

  const email =
    body.email !== undefined
      ? typeof body.email === 'string' && isValidEmail(body.email.trim().toLowerCase())
        ? body.email.trim().toLowerCase()
        : null
      : String(existing.email);
  if (!email || email.length > 200) return c.json({ error: 'invalid_email' }, 400);

  const dup = await db
    .prepare(`SELECT id FROM vendors WHERE email = ?1 AND id != ?2`)
    .bind(email, vendorId)
    .first();
  if (dup) return c.json({ error: 'vendor_email_exists' }, 409);

  const phone =
    body.phone !== undefined
      ? typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : null
      : ((existing.phone as string | null) ?? null);
  const whatsapp =
    body.whatsapp !== undefined
      ? typeof body.whatsapp === 'string' && body.whatsapp.trim()
        ? body.whatsapp.trim()
        : null
      : ((existing.whatsapp as string | null) ?? null);

  const currentProfile = await db
    .prepare(`SELECT * FROM vendor_profiles WHERE vendor_id = ?1`)
    .bind(vendorId)
    .first<Record<string, unknown>>();

  const businessName =
    body.business_name !== undefined
      ? typeof body.business_name === 'string' && body.business_name.trim()
        ? body.business_name.trim()
        : null
      : String(currentProfile?.business_name ?? existing.owner_name);
  if (!businessName || businessName.length > 180) return c.json({ error: 'invalid_business_name' }, 400);

  const category =
    body.category !== undefined
      ? typeof body.category === 'string' && body.category.trim()
        ? body.category.trim()
        : null
      : ((currentProfile?.category as string | null) ?? null);
  const instagram =
    body.instagram !== undefined
      ? typeof body.instagram === 'string' && body.instagram.trim()
        ? body.instagram.trim()
        : null
      : ((currentProfile?.instagram as string | null) ?? null);
  const location =
    body.location !== undefined
      ? typeof body.location === 'string' && body.location.trim()
        ? body.location.trim()
        : null
      : ((currentProfile?.location as string | null) ?? null);

  const ts = nowIso();
  await db.batch([
    db
      .prepare(
        `UPDATE vendors
         SET owner_name = ?1, email = ?2, phone = ?3, whatsapp = ?4, updated_by = ?5, updated_at = ?6
         WHERE id = ?7 AND archived_at IS NULL`,
      )
      .bind(ownerName, email, phone, whatsapp, admin.id, ts, vendorId),
    db
      .prepare(
        `UPDATE vendor_profiles
         SET business_name = ?1, category = ?2, instagram = ?3, location = ?4, updated_at = ?5
         WHERE vendor_id = ?6`,
      )
      .bind(businessName, category, instagram, location, ts, vendorId),
  ]);

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor.updated',
    vendorId,
    targetType: 'vendor',
    targetId: vendorId,
    metadata: { owner_name: ownerName, email, business_name: businessName, category, location },
  });

  const updated = await db
    .prepare(
      `SELECT v.*, p.business_name, p.category, p.instagram, p.location
       FROM vendors v
       LEFT JOIN vendor_profiles p ON p.vendor_id = v.id
       WHERE v.id = ?1`,
    )
    .bind(vendorId)
    .first();

  return c.json({ vendor: updated });
});

vendorsRoute.post('/:id/status', requireAdmin(), requirePermission('vendors.status'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const existing = await findActiveVendor(db, vendorId);
  if (!existing) return c.json({ error: 'vendor_not_found' }, 404);

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return c.json({ error: 'invalid_json' }, 400);

  const nextStatus = typeof body.status === 'string' ? body.status.trim() : '';
  const reason = typeof body.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;

  if (!VALID_STATUS_SET.has(nextStatus)) return c.json({ error: 'invalid_status' }, 400);

  const prevStatus = String(existing.status) as VendorStatus;
  const historyId = crypto.randomUUID();
  const ts = nowIso();

  await db.batch([
    db
      .prepare(`UPDATE vendors SET status = ?1, updated_by = ?2, updated_at = ?3 WHERE id = ?4 AND archived_at IS NULL`)
      .bind(nextStatus, admin.id, ts, vendorId),
    db
      .prepare(
        `INSERT INTO vendor_status_history
          (id, vendor_id, from_status, to_status, reason, changed_by, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
      )
      .bind(historyId, vendorId, prevStatus, nextStatus, reason, admin.id, ts),
  ]);

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor.status_changed',
    vendorId,
    targetType: 'vendor',
    targetId: vendorId,
    metadata: { from_status: prevStatus, to_status: nextStatus, reason },
  });

  return c.json({ vendor_id: vendorId, from_status: prevStatus, status: nextStatus, reason });
});

vendorsRoute.post('/:id/archive', requireAdmin(), requirePermission('vendors.archive'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const existing = await findAnyVendor(db, vendorId);
  if (!existing) return c.json({ error: 'vendor_not_found' }, 404);
  if (existing.archived_at) return c.json({ error: 'vendor_already_archived' }, 409);

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const reason = typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 500) : null;
  const ts = nowIso();

  await db
    .prepare(
      `UPDATE vendors
       SET archived_at = ?1, archived_by = ?2, archive_reason = ?3, updated_by = ?2, updated_at = ?1
       WHERE id = ?4`,
    )
    .bind(ts, admin.id, reason, vendorId)
    .run();

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor.archived',
    vendorId,
    targetType: 'vendor',
    targetId: vendorId,
    metadata: { reason, preserved_status: existing.status },
  });

  return c.json({ vendor_id: vendorId, archived_at: ts, archive_reason: reason });
});

vendorsRoute.post('/:id/restore', requireAdmin(), requirePermission('vendors.restore'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const existing = await findAnyVendor(db, vendorId);
  if (!existing) return c.json({ error: 'vendor_not_found' }, 404);
  if (!existing.archived_at) return c.json({ error: 'vendor_not_archived' }, 409);

  const ts = nowIso();
  await db
    .prepare(
      `UPDATE vendors
       SET archived_at = NULL, archived_by = NULL, archive_reason = NULL, updated_by = ?1, updated_at = ?2
       WHERE id = ?3`,
    )
    .bind(admin.id, ts, vendorId)
    .run();

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor.restored',
    vendorId,
    targetType: 'vendor',
    targetId: vendorId,
    metadata: { status: existing.status },
  });

  return c.json({ vendor_id: vendorId, archived_at: null, status: existing.status });
});

vendorsRoute.get('/:id/notes', requireAdmin(), requirePermission('vendor_notes.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const vendorId = c.req.param('id');
  const vendor = await findAnyVendor(db, vendorId);
  if (!vendor) return c.json({ error: 'vendor_not_found' }, 404);

  const notes = await db
    .prepare(
      `SELECT id, vendor_id, author_id, body, created_at, updated_at
       FROM vendor_internal_notes WHERE vendor_id = ?1 ORDER BY created_at DESC`,
    )
    .bind(vendorId)
    .all();

  return c.json({ notes: notes.results ?? [] });
});

vendorsRoute.post('/:id/notes', requireAdmin(), requirePermission('vendor_notes.create'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const vendor = await findAnyVendor(db, vendorId);
  if (!vendor) return c.json({ error: 'vendor_not_found' }, 404);

  const bodyJson = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const noteBody = typeof bodyJson?.body === 'string' ? bodyJson.body.trim() : '';
  if (!noteBody || noteBody.length > 4000) return c.json({ error: 'invalid_note_body' }, 400);

  const noteId = crypto.randomUUID();
  const ts = nowIso();

  await db
    .prepare(
      `INSERT INTO vendor_internal_notes (id, vendor_id, author_id, body, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
    )
    .bind(noteId, vendorId, admin.id, noteBody, ts)
    .run();

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor_note.created',
    vendorId,
    targetType: 'vendor_note',
    targetId: noteId,
  });

  return c.json(
    { note: { id: noteId, vendor_id: vendorId, author_id: admin.id, body: noteBody, created_at: ts, updated_at: ts } },
    201,
  );
});

vendorsRoute.patch('/:id/notes/:noteId', requireAdmin(), requirePermission('vendor_notes.edit'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const noteId = c.req.param('noteId');

  const note = await db
    .prepare(`SELECT * FROM vendor_internal_notes WHERE id = ?1 AND vendor_id = ?2`)
    .bind(noteId, vendorId)
    .first();
  if (!note) return c.json({ error: 'note_not_found' }, 404);

  const bodyJson = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  const noteBody = typeof bodyJson?.body === 'string' ? bodyJson.body.trim() : '';
  if (!noteBody || noteBody.length > 4000) return c.json({ error: 'invalid_note_body' }, 400);

  const ts = nowIso();
  await db
    .prepare(`UPDATE vendor_internal_notes SET body = ?1, updated_at = ?2 WHERE id = ?3 AND vendor_id = ?4`)
    .bind(noteBody, ts, noteId, vendorId)
    .run();

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor_note.updated',
    vendorId,
    targetType: 'vendor_note',
    targetId: noteId,
  });

  return c.json({ note: { ...note, body: noteBody, updated_at: ts } });
});

vendorsRoute.delete('/:id/notes/:noteId', requireAdmin(), requirePermission('vendor_notes.delete'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const admin = c.get('admin');
  const vendorId = c.req.param('id');
  const noteId = c.req.param('noteId');

  const note = await db
    .prepare(`SELECT id FROM vendor_internal_notes WHERE id = ?1 AND vendor_id = ?2`)
    .bind(noteId, vendorId)
    .first();
  if (!note) return c.json({ error: 'note_not_found' }, 404);

  await db
    .prepare(`DELETE FROM vendor_internal_notes WHERE id = ?1 AND vendor_id = ?2`)
    .bind(noteId, vendorId)
    .run();

  await logVendorActivity(db, {
    actorId: admin.id,
    actorRole: admin.role,
    action: 'vendor_note.deleted',
    vendorId,
    targetType: 'vendor_note',
    targetId: noteId,
  });

  return c.json({ deleted: true, id: noteId });
});

vendorsRoute.get('/:id/activity', requireAdmin(), requirePermission('activity.view'), async (c) => {
  const db = c.env.DB;
  if (!db) return c.json({ error: 'database_unavailable' }, 500);

  const vendorId = c.req.param('id');
  const vendor = await findAnyVendor(db, vendorId);
  if (!vendor) return c.json({ error: 'vendor_not_found' }, 404);

  const logs = await db
    .prepare(
      `SELECT id, actor_id, actor_role, action, vendor_id, target_type, target_id, metadata_json, created_at
       FROM vendor_activity_logs WHERE vendor_id = ?1 ORDER BY created_at DESC`,
    )
    .bind(vendorId)
    .all();

  return c.json({ activity: logs.results ?? [] });
});
