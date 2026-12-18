import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { twoFactor } from 'better-auth/plugins';
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS, MIN_PASSWORD_LENGTH } from '@platform/shared';
import type { Bindings } from './env';
import { sendEmail } from './mailer';
import { clientIp, errText, recentFailureCount, recordLoginEvent } from './security';

export type AuthProblem = 'DB_MISSING' | 'SECRET_MISSING' | 'SECRET_TOO_SHORT' | 'BASE_URL_INVALID';

const PROBLEM_TEXT: Record<AuthProblem, string> = {
  DB_MISSING: 'D1 binding "DB" is missing (check apps/api/wrangler.jsonc was the config that deployed)',
  SECRET_MISSING: 'BETTER_AUTH_SECRET is not set on this Worker (add it as a Secret, not a plain variable)',
  SECRET_TOO_SHORT: 'BETTER_AUTH_SECRET is shorter than 32 characters',
  BASE_URL_INVALID: 'BETTER_AUTH_URL is not a valid http(s) URL; ignoring it and inferring the origin from the request',
};

/** Thrown for configuration/initialisation faults so callers can tell them from ordinary bugs. */
export class AuthConfigError extends Error {
  readonly code: string;
  readonly problems: AuthProblem[];
  constructor(code: string, message: string, problems: AuthProblem[] = [], cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'AuthConfigError';
    this.code = code;
    this.problems = problems;
  }
}

/** Codes only, never values. DB_MISSING and SECRET_* stop auth; BASE_URL_INVALID is tolerated. */
export function authConfigProblems(env: Bindings): AuthProblem[] {
  const problems: AuthProblem[] = [];
  if (!env.DB) problems.push('DB_MISSING');
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret) problems.push('SECRET_MISSING');
  else if (secret.length < 32) problems.push('SECRET_TOO_SHORT');
  if (env.BETTER_AUTH_URL) {
    try {
      const { protocol } = new URL(env.BETTER_AUTH_URL);
      if (protocol !== 'https:' && protocol !== 'http:') problems.push('BASE_URL_INVALID');
    } catch {
      problems.push('BASE_URL_INVALID');
    }
  }
  return problems;
}

/**
 * Better Auth is created per request because the D1 binding only exists inside a request
 * (risk 1 in the architecture notes). `ctx` lets emails and log writes finish after the
 * response is sent, without slowing the sign-in down.
 */
export function createAuth(env: Bindings, ctx?: ExecutionContext) {
  const problems = authConfigProblems(env);
  const fatal = problems.filter((p) => p !== 'BASE_URL_INVALID');
  if (fatal.length) {
    throw new AuthConfigError(
      'AUTH_CONFIG_INVALID',
      `Auth configuration invalid: ${fatal.map((p) => PROBLEM_TEXT[p]).join('; ')}`,
      fatal,
    );
  }
  if (problems.includes('BASE_URL_INVALID')) console.warn(PROBLEM_TEXT.BASE_URL_INVALID);

  const db = env.DB as D1Database;
  const secret = env.BETTER_AUTH_SECRET as string;
  const baseURL = problems.includes('BASE_URL_INVALID') ? undefined : env.BETTER_AUTH_URL || undefined;

  const defer = (p: Promise<unknown>) => {
    const safe = p.catch((e) => console.error(errText(e)));
    if (ctx) ctx.waitUntil(safe);
  };

  const dev = env.ENVIRONMENT === 'development';
  const trustedOrigins = (env.TRUSTED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (dev) {
    trustedOrigins.push(
      'http://localhost:5173',
      'http://localhost:8787',
      'https://*.app.github.dev', // GitHub Codespaces forwarded ports
    );
  }

  try {
    return betterAuth({
      appName: 'Vendor Platform',
      secret,
      baseURL,
      trustedOrigins,
      database: db,

      emailAndPassword: {
        enabled: true,
        // Admin accounts are created by the setup command or by a Super Admin, never by public sign-up.
        disableSignUp: true,
        requireEmailVerification: true,
        minPasswordLength: MIN_PASSWORD_LENGTH,
        maxPasswordLength: 128,
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, url }) => {
          defer(
            sendEmail(env, {
              to: user.email,
              subject: 'Reset your password',
              text: `Use this link to choose a new password. It expires soon and can be used once.\n\n${url}\n\nIf you did not ask for this, you can ignore this email.`,
            }),
          );
        },
      },

      emailVerification: {
        sendVerificationEmail: async ({ user, url }) => {
          defer(
            sendEmail(env, {
              to: user.email,
              subject: 'Verify your email address',
              text: `Open this link to verify your email address:\n\n${url}`,
            }),
          );
        },
      },

      session: {
        expiresIn: 60 * 60 * 24 * 7, // 7 days
        updateAge: 60 * 60 * 24, // refresh once a day
      },

      user: {
        additionalFields: {
          // Server-owned: input:false means a client can never set its own role.
          role: { type: 'string', required: false, defaultValue: 'support', input: false },
        },
      },

      advanced: {
        ipAddress: { ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for'] },
      },

      plugins: [twoFactor({ issuer: 'Vendor Platform' })],

      hooks: {
        // Lockout: too many recent failures for this email blocks further attempts for a while.
        before: createAuthMiddleware(async (c) => {
          if (c.path !== '/sign-in/email') return;
          const email = String((c.body as { email?: string } | undefined)?.email ?? '')
            .trim()
            .toLowerCase();
          if (!email) return;
          let failures: number;
          try {
            failures = await recentFailureCount(db, email);
          } catch (e) {
            console.error(`Lockout check failed (is migration 0001 applied?): ${errText(e)}`);
            throw new APIError('INTERNAL_SERVER_ERROR', { message: 'Sign-in is temporarily unavailable.' });
          }
          if (failures >= MAX_FAILED_LOGINS) {
            throw new APIError('TOO_MANY_REQUESTS', {
              message: `Too many failed attempts. Try again in ${LOCKOUT_MINUTES} minutes or reset your password.`,
            });
          }
        }),
        // Failed-login monitoring: record every password check, success or failure.
        after: createAuthMiddleware(async (c) => {
          if (c.path !== '/sign-in/email') return;
          const email = String((c.body as { email?: string } | undefined)?.email ?? '')
            .trim()
            .toLowerCase();
          if (!email) return;
          const failed = c.context.returned instanceof APIError;
          defer(
            recordLoginEvent(db, {
              email,
              ip: clientIp(c.headers),
              userAgent: c.headers?.get('user-agent') ?? null,
              success: !failed,
              reason: failed ? 'password_or_state_rejected' : undefined,
            }),
          );
        }),
      },
    });
  } catch (e) {
    // betterAuth() itself threw (bad adapter, bad option). Surface a readable message.
    throw new AuthConfigError('AUTH_INIT_FAILED', `betterAuth() init failed: ${errText(e)}`, [], e);
  }
}

export type Auth = ReturnType<typeof createAuth>;
