# Setup

Requires Node 20 or newer and a Cloudflare account (free plan is fine to start).

## 1. Install

```
npm install
npm run typecheck
```

Typecheck has never been run on this scaffold. Fix any errors it reports before continuing.

## 2. First-time local setup (authentication)

```
npm run init       # creates apps/api/.dev.vars with random secrets
npm run dev:api    # leave running
npm run setup      # second terminal: database tables + your Super Admin account
```

Details and production steps: `docs/AUTH.md`.

## 3. Run locally

Two terminals:

```
npm run dev:api      # http://localhost:8787  (local D1/R2 simulation)
npm run dev:admin    # http://localhost:5173
```

Open the admin URL. The dashboard shows "API online" when the health endpoint answers.
Locally, `DB: ok` and `R2: ok` should appear; if a binding is missing it shows "not configured".

## 4. Create Cloudflare resources

Run inside `apps/api`:

```
npx wrangler login
npx wrangler d1 create vendor-platform-db
npx wrangler r2 bucket create vendor-platform-media
```

Copy the printed `database_id` into `apps/api/wrangler.jsonc` (replace
`REPLACE_WITH_D1_DATABASE_ID`). R2 must be enabled on your account first (Cloudflare dashboard → R2).

## 5. Deploy

From the repository root:

```
npm run deploy
```

You get a free `*.workers.dev` address. Follow the production steps in `docs/AUTH.md` before first use.

## Environment variables and secrets

None required yet. Planned (set with `npx wrangler secret put NAME`, never committed):

| Name | Purpose |
|---|---|
| `BETTER_AUTH_SECRET` | Signs sessions (required) |
| `SETUP_TOKEN` | Only while creating the first Super Admin; delete afterwards |
| `BREVO_API_KEY` | Verification and reset emails |
| `APP_URL` | Optional. Public https origin used in vendor invitation links (falls back to `BETTER_AUTH_URL`, then the request origin) |
| `EMAIL_FROM` | Verified sender address |

For local development put values in `apps/api/.dev.vars` (git-ignored).

## API

| Method | Path | Description |
|---|---|---|
| ALL | `/api/auth/*` | Better Auth (sign-in, sign-out, sessions, 2FA, password reset) |
| GET | `/api/me` | Signed-in admin and permissions |
| GET | `/api/admins` | Platform administrator directory (permission-gated) |
| GET | `/api/admins/roles` | Fixed role/permission matrix |
| PATCH | `/api/admins/:id/role` | Change an administrator role; records history |
| GET | `/api/admins/:id/role-history` | Audited role changes for an administrator |
| GET/POST/PATCH | `/api/vendors/*` | Vendor management and internal notes; see route implementation |
| POST | `/api/setup/*` | One-time setup; only exists while `SETUP_TOKEN` is set |
| GET | `/api/health` | `{ status, service, time, checks: { database, storage } }`, no secrets or error details |
