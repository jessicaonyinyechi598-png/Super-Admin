import type { AdminUser } from '@platform/shared';
import type { Entitlements } from './entitlements';

// Bindings come from wrangler.jsonc; secrets come from `wrangler secret put` (production)
// or apps/api/.dev.vars (local). DB is optional in the type so /api/health can report
// a missing binding instead of crashing.
export type Bindings = {
  DB?: D1Database;
  MEDIA?: R2Bucket;

  ENVIRONMENT?: string; // "development" locally
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string; // optional; inferred from the request when absent
  APP_URL?: string; // public https origin used in invitation links; falls back to BETTER_AUTH_URL, then the request origin
  TRUSTED_ORIGINS?: string; // optional, comma-separated extra origins
  SETUP_TOKEN?: string; // only set while creating the first Super Admin
  REQUIRE_2FA?: string; // "false" turns the server-side 2FA requirement off
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  PAYMENT_ENCRYPTION_KEY?: string; // base64-encoded 32-byte AES-GCM key
  CLOUDFLARE_API_TOKEN?: string; // Cloudflare for SaaS: SSL and Certificates Read/Write
  CLOUDFLARE_ZONE_ID?: string;
  CLOUDFLARE_CNAME_TARGET?: string; // Managed CNAME target configured for Cloudflare for SaaS
};

export interface VendorContext {
  userId: string;
  email: string;
  name: string;
  vendorId: string;
  vendorStatus: string;
  memberRole: 'owner' | 'manager' | 'staff';
}

export type Variables = { admin: AdminUser; vendor: VendorContext; entitlements: Entitlements };
export type HonoEnv = { Bindings: Bindings; Variables: Variables };
