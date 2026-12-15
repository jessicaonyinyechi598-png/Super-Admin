# Phase 9 — Storefront domain management

The initial domain claim and TXT ownership workflow is described here. The Cloudflare for SaaS provisioning, status synchronization, certificate readiness, and safe activation flow are now documented in `docs/PHASE-9-CLOUDFLARE-SAAS.md`.

## Vendor endpoints

- `GET /api/vendor/domains` — list domains and provider state/instructions.
- `POST /api/vendor/domains` — owner requests a custom domain and receives the platform TXT ownership challenge.
- `POST /api/vendor/domains/:id/verify` — verify the platform ownership challenge.
- `DELETE /api/vendor/domains/:id` — remove the Cloudflare custom hostname, then mark the local domain removed.

## Platform-admin endpoints

- `POST /api/vendors/domains/:id/provision` — create the custom hostname in Cloudflare for SaaS after the platform TXT challenge is verified.
- `POST /api/vendors/domains/:id/sync` — refresh Cloudflare hostname and certificate states and validation records.
- `POST /api/vendors/domains/:id/activate` — activate only when hostname status, SSL status, and public CNAME target are all verified.

## Public resolution

`GET /api/storefront/resolve?hostname=shop.example.com` resolves only domains that are locally active, ownership-verified, SSL-active, and attached to an active vendor storefront. The edge must route the hostname to this Worker.

See `docs/PHASE-9-CLOUDFLARE-SAAS.md` for Cloudflare account prerequisites, secrets, vendor DNS instructions, and limitations. No live Cloudflare provisioning or production deployment has been performed.
