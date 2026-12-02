import { createAuthClient } from 'better-auth/react';
import { twoFactorClient } from 'better-auth/client/plugins';

// Same origin as the app, so session cookies are first-party and no CORS is needed.
export const authClient = createAuthClient({
  plugins: [twoFactorClient()],
});

/** Loose result shape for auth calls; the pages only read `data` and `error.message`. */
export interface AuthResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
  error?: { message?: string; code?: string; status?: number } | null;
}
