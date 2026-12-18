import { LOCKOUT_MINUTES } from '@platform/shared';

export interface LoginEvent {
  email: string;
  ip: string | null;
  userAgent: string | null;
  success: boolean;
  reason?: string;
}

/** "Name: message" for any thrown value, so logs always carry a readable line. */
export function errText(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

// Same DDL as migrations/0001_login_events.sql (all IF NOT EXISTS, so it is safe next to the migration).
const LOGIN_EVENTS_DDL = [
  `CREATE TABLE IF NOT EXISTS login_events (
    id         TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    ip         TEXT,
    user_agent TEXT,
    success    INTEGER NOT NULL,
    reason     TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  )`,
  'CREATE INDEX IF NOT EXISTS idx_login_events_email_time ON login_events (email, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_login_events_time ON login_events (created_at)',
];

/** Safety net if migration 0001 was never applied to the remote database. */
export async function ensureLoginEvents(db: D1Database): Promise<void> {
  await db.batch(LOGIN_EVENTS_DDL.map((sql) => db.prepare(sql)));
}

export async function recordLoginEvent(db: D1Database, e: LoginEvent): Promise<void> {
  await db
    .prepare(
      'INSERT INTO login_events (id, email, ip, user_agent, success, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    )
    .bind(crypto.randomUUID(), e.email, e.ip, e.userAgent?.slice(0, 300) ?? null, e.success ? 1 : 0, e.reason ?? null)
    .run();
}

async function countFailures(db: D1Database, email: string, since: string): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM login_events WHERE email = ?1 AND success = 0 AND created_at > ?2')
    .bind(email, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

/** Failed sign-ins for this email inside the lockout window. */
export async function recentFailureCount(db: D1Database, email: string): Promise<number> {
  const since = new Date(Date.now() - LOCKOUT_MINUTES * 60_000).toISOString();
  try {
    return await countFailures(db, email, since);
  } catch (e) {
    const msg = errText(e);
    if (!/no such table/i.test(msg) || !/login_events/i.test(msg)) throw e;
    console.error('login_events table missing; creating it now. Apply migration 0001 to remove this warning.');
    await ensureLoginEvents(db);
    return countFailures(db, email, since);
  }
}

export function clientIp(headers: Headers | undefined): string | null {
  if (!headers) return null;
  return headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
}
