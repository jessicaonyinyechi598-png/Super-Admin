import { LOCKOUT_MINUTES } from '@platform/shared';

export interface LoginEvent {
  email: string;
  ip: string | null;
  userAgent: string | null;
  success: boolean;
  reason?: string;
}

export async function recordLoginEvent(db: D1Database, e: LoginEvent): Promise<void> {
  await db
    .prepare(
      'INSERT INTO login_events (id, email, ip, user_agent, success, reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6)',
    )
    .bind(crypto.randomUUID(), e.email, e.ip, e.userAgent?.slice(0, 300) ?? null, e.success ? 1 : 0, e.reason ?? null)
    .run();
}

/** Failed sign-ins for this email inside the lockout window. */
export async function recentFailureCount(db: D1Database, email: string): Promise<number> {
  const since = new Date(Date.now() - LOCKOUT_MINUTES * 60_000).toISOString();
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM login_events WHERE email = ?1 AND success = 0 AND created_at > ?2')
    .bind(email, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export function clientIp(headers: Headers | undefined): string | null {
  if (!headers) return null;
  return headers.get('cf-connecting-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
}
