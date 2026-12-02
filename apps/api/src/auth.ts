import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { twoFactor } from 'better-auth/plugins';
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS, MIN_PASSWORD_LENGTH } from '@platform/shared';
import type { Bindings } from './env';
import { sendEmail } from './mailer';
import { clientIp, recentFailureCount, recordLoginEvent } from './security';

/**
 * Better Auth is created per request because the D1 binding only exists inside a request
 * (risk 1 in the architecture notes). `ctx` lets emails and log writes finish after the
 * response is sent, without slowing the sign-in down.
 */
export function createAuth(env: Bindings, ctx?: ExecutionContext) {
  const db = env.DB;
  if (!db) throw new Error('D1 binding "DB" is missing');
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    throw new Error('BETTER_AUTH_SECRET is missing or shorter than 32 characters');
  }

  const defer = (p: Promise<unknown>) => {
    const safe = p.catch((e) => console.error(e));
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

  return betterAuth({
    appName: 'Vendor Platform',
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL || undefined,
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
            subject: 'Reset your admin password',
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
            subject: 'Verify your admin email address',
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
          console.error('Lockout check failed (is migration 0001 applied?)', e);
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
}

export type Auth = ReturnType<typeof createAuth>;
