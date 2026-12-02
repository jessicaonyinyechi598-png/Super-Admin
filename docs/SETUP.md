# Setup

Requires Node 20 or newer and a Cloudflare account (free plan is fine to start).

## 1. Install

```
npm install
npm run typecheck
```

Typecheck has never been run on this scaffold. Fix any errors it reports before continuing.

## 2. Run locally

Two terminals:

```
npm run dev:api      # http://localhost:8787  (local D1/R2 simulation)
npm run dev:admin    # http://localhost:5173
```

Open the admin URL. The dashboard shows "API online" when the health endpoint answers.
Locally, `DB: ok` and `R2: ok` should appear; if a binding is missing it shows "not configured".

## 3. Create Cloudflare resources

Run inside `apps/api`:

```
npx wrangler login
npx wrangler d1 create vendor-platform-db
npx wrangler r2 bucket create vendor-platform-media
```

Copy the printed `database_id` into `apps/api/wrangler.jsonc` (replace
`REPLACE_WITH_D1_DATABASE_ID`). R2 must be enabled on your account first (Cloudflare dashboard → R2).

## 4. Deploy

From the repository root:

```
npm run deploy
```

You get a free `*.workers.dev` address. **Do not share it until authentication exists.**

## Environment variables and secrets

None required yet. Planned (set with `npx wrangler secret put NAME`, never committed):

| Name | Purpose |
|---|---|
| `BETTER_AUTH_SECRET` | Signs sessions |
| `BREVO_API_KEY` | Verification and reset emails |
| `EMAIL_FROM` | Verified sender address |

For local development put values in `apps/api/.dev.vars` (git-ignored).

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | `{ status, service, time, checks: { database, storage } }`, no secrets or error details |
