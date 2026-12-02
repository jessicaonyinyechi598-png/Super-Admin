import type { AdminUser } from '@platform/shared';

// Bindings come from wrangler.jsonc; secrets come from `wrangler secret put` (production)
// or apps/api/.dev.vars (local). DB is optional in the type so /api/health can report
// a missing binding instead of crashing.
export type Bindings = {
  DB?: D1Database;
  MEDIA?: R2Bucket;

  ENVIRONMENT?: string; // "development" locally
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string; // optional; inferred from the request when absent
  TRUSTED_ORIGINS?: string; // optional, comma-separated extra origins
  SETUP_TOKEN?: string; // only set while creating the first Super Admin
  REQUIRE_2FA?: string; // "false" turns the server-side 2FA requirement off
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
};

export type Variables = { admin: AdminUser };
export type HonoEnv = { Bindings: Bindings; Variables: Variables };
