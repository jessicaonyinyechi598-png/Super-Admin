# Architecture

## How the pieces connect

```
Browser ── HTTPS ──> Cloudflare Worker (Hono)
                       ├─ /api/*   -> API routes
                       ├─ DB       -> D1 (SQLite database)
                       ├─ MEDIA    -> R2 (file storage)
                       └─ other paths -> static admin app (built React files)
```

- **React admin app** runs in the browser. It only talks to `/api/*`.
- **Hono** is the small web framework inside the Worker that defines the API routes.
- **D1** holds all records. **R2** holds uploaded images and video.
- The browser never talks to D1 or R2 directly. Every upload and query goes through the API so
  permissions are checked first.

## Decisions

| # | Decision | Why | Trade-off |
|---|---|---|---|
| 1 | One Worker serves the API and the admin build (recommendation, not a brief requirement) | One deploy, one URL, no cross-origin setup | Admin and API deploy together |
| 2 | npm workspaces monorepo with `packages/shared` | Vendor Portal and public site can reuse types and the API | Slightly more setup than one app |
| 3 | `run_worker_first: ["/api/*"]` | Worker code only runs for API calls; static files are served directly | Static files get headers from `apps/admin/public/_headers`, not from the Worker |
| 4 | Theme is CSS variables set on `<html>` | Changing the accent never touches page code | Preferences are per browser until saved to the admin account |
| 5 | Accent text shade is computed | Keeps links and small text readable for any chosen colour | Links may differ slightly from the exact chosen colour |
| 6 | No fake auth, no mock data | Per the brief | Dashboard shows "—" until real data exists |

## Authentication (planned)

Better Auth on Hono + D1. Known risks: D1 is only reachable inside a request, so auth is created
per request; password hashing is CPU-heavy and may exceed the free Workers CPU limit; email
verification and password reset need an email provider (Brevo, sender address, no domain needed
at first); 2FA via authenticator app needs no email.

## Tenant isolation (planned)

D1 has no row-level security. Every vendor-owned table carries `vendor_id`, and every query goes
through a helper that requires it. Authorisation lives in API middleware, never in the front end.
