# Vendor Platform – Super Admin Portal

Private internal tool for managing hair-vendor clients: vendors, products, storefronts and activity.
Vendor Portal and public website come later and will reuse the same API and database.

> **Status: Phase 1 scaffold, UNTESTED.** The files were written without being able to install
> packages or run anything. Run the steps in `docs/SETUP.md`, then `npm run typecheck`, before
> relying on any of it. There is **no authentication yet**: do not deploy this publicly.

## What exists

| Area | State |
|---|---|
| Admin app (React + TypeScript + Vite) | Responsive shell: collapsible sidebar, mobile drawer, top bar, breadcrumbs |
| Dashboard | Welcome, 8 stat cards, pending approvals, storefront overview, recent registrations and activity, all as labelled empty states (no fake numbers) |
| Theme | Light/dark/system, accent presets, custom HEX, contrast-safe text shade, live preview, reset; saved in the browser |
| API (Hono on Cloudflare Workers) | `GET /api/health`, reports whether D1 and R2 are reachable |
| Database / storage | D1 and R2 bindings configured; schema proposal in `docs/DATABASE.md`, no migrations yet |
| Everything else | Placeholder pages that name the phase they belong to |

## Layout

```
apps/admin        React admin app
apps/api          Hono Worker (also serves the built admin app)
packages/shared   Types and constants shared by all apps
docs/             Architecture, database, setup
```

## Commands

```
npm install
npm run dev:api     # Worker on :8787
npm run dev:admin   # Admin app on :5173 (proxies /api to the Worker)
npm run typecheck
npm run build
npm run deploy
```

## Next steps

1. Run setup and typecheck; fix anything that surfaces.
2. Review the schema proposal in `docs/DATABASE.md`.
3. Build authentication (Better Auth, authenticator-app 2FA, one-time Super Admin setup command).
