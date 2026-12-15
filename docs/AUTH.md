# Authentication and permissions

**Status: written but UNTESTED.** It has never been installed or run. Expect small fixes on first run.

## What it does

| Feature | How |
|---|---|
| Email + password | Better Auth, passwords hashed by the library, never stored or shown in plain text |
| Public sign-up | Disabled. Admins come from the setup command (or, later, from Super Admin → Admin management) |
| Email verification | Required. The first Super Admin is created already verified |
| 2FA | Authenticator app (TOTP) plus one-time backup codes. Required for every admin: the API refuses data until it is on |
| Password recovery | "Forgot password" email link; resetting signs out other devices |
| Session management | 7-day sessions; Security page lists devices and can sign them out |
| Failed-login monitoring | Every password check is written to `login_events` (email, IP, device; never the password) |
| Lockout | 5 failed attempts for an email in 15 minutes blocks further tries for the rest of the window |
| Roles | `super_admin`, `admin`, `support` stored on the user; set only by the server, never by the browser |
| Permissions | Fixed map in `packages/shared/src/index.ts`, enforced by `requireAdmin()` and `requirePermission()` in the API |

Trade-off to know: the lockout is per email, so someone who knows your email could lock you out for
15 minutes by guessing. The alternative (per-IP only) is weaker against slow guessing. 2FA still protects
the account either way.

## First-time setup (local)

```
npm install
npm run init          # creates apps/api/.dev.vars with random secrets
npm run dev:api       # keep running (stop and restart it if it was already running)
npm run setup         # in a second terminal: migrations + create your Super Admin
```

Then open the app, sign in, and set up 2FA when asked. In development, emails (verification, password
reset) are printed in the `dev:api` terminal instead of being sent.

## Production setup

1. `npx wrangler secret put BETTER_AUTH_SECRET` (a random 32+ character string).
2. `npx wrangler secret put SETUP_TOKEN` (another random string).
3. `npm run db:migrate:remote`, then `npm run deploy`.
4. `API_URL=https://<your-worker>.workers.dev npm run setup`.
5. **Remove the setup door:** `npx wrangler secret delete SETUP_TOKEN`.
6. For real emails add `BREVO_API_KEY` and `EMAIL_FROM` as secrets (sender must be verified in Brevo).

## Known gaps (not done yet)

- Better Auth's own tables are created by the setup endpoint, not by files in `apps/api/migrations/`.
  Revisit when the full schema is approved.
- No per-IP rate limiting beyond the email lockout.
- Admin directory, fixed role visibility, and audited role changes are implemented in Phase 4. Inviting or creating additional administrator accounts remains deferred to the later account-provisioning phase.
- Activity feed UI for `login_events` is Phase 7.
- Free Workers plan: password hashing may exceed the CPU limit; if sign-in fails there, use the paid plan.
