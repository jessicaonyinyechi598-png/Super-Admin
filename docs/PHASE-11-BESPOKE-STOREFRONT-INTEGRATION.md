# Phase 11 — Bespoke storefront integration

## Goal

Allow a separately designed customer-facing website to use the vendor's existing platform storefront, catalogue, inventory, customers, order engine and payment configuration. The bespoke website is a presentation layer, not a second commerce backend.

## Implemented in this source snapshot

- Migration `0015_bespoke_storefront_integrations.sql` creates one integration configuration per storefront/vendor and backfills existing storefronts in standard mode.
- Vendor owners can choose standard or bespoke mode and configure one exact HTTPS origin.
- The Vendor Portal includes a Custom Website Integration page with the public API endpoints and a developer handoff example.
- The public storefront response identifies the configured integration mode.
- Public storefront API CORS is restricted to the configured external origin; no wildcard origin or credentialed CORS is used.
- Public catalogue and order endpoints continue to use the existing storefront slug and shared commerce tables.
- Existing Paystack initialization remains attached to the shared order and vendor payment settings.

## Public integration endpoints

- `GET /api/storefront/{slug}` — public business and product catalogue.
- `POST /api/storefront/{slug}/orders` — create web or WhatsApp order through the shared order engine.
- `POST /api/storefront/{slug}/orders/{orderId}/paystack/initialize` — initialize payment for an eligible web order using its one-time payment access token.
- `GET /api/storefront/payment/verify/{reference}` — server-side Paystack verification for the returned payment reference; the bespoke origin is allowed only for the matching vendor transaction.

For a bespoke storefront, use the platform API origin shown in the Vendor Portal when constructing absolute API URLs. The Paystack callback returns to the configured bespoke origin with `payment_reference` in the query string. The custom frontend should call the payment verification endpoint and display success only when the API returns `verified: true`. The vendor portal endpoints are private and must never be called from a public website. Paystack secret keys are never sent to the browser.

## Not included / deployment work

- Designing, hosting or deploying a vendor's bespoke frontend.
- Automatic GitHub repository creation or CI/CD for client websites.
- Custom domain DNS/Cloudflare edge configuration; this remains Phase 9 deployment work.
- End-to-end browser tests against a live bespoke website.
- Full TypeScript checks and API integration tests; the dependency installation checkpoint remains outstanding.

## Configuration rules

- Only the vendor owner can change the integration mode or external origin.
- Only HTTPS origins are accepted; paths, query strings, fragments and credentials are rejected.
- An origin already assigned to another vendor cannot be reused.
- Browser CORS is exact-origin and public-only. It does not grant vendor account access.
- Switching to standard mode disables cross-origin access while retaining the standard storefront.
