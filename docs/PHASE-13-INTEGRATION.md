# Phase 13 — Platform integration increment

**Scope:** connect the Vendor Portal overview to the commerce data already created in earlier phases. This is a source implementation increment, not a production release.

## Delivered

- Added `GET /api/vendor/overview`, protected by `requireVendor()`.
- Tenant identity is derived exclusively from the authenticated user's active vendor membership. The route does not accept a vendor ID in its body or query string.
- Overview returns active product count, total order count, open order count, saved customer count, paid/offline revenue for the last 30 days, and the five most recent orders.
- Revenue excludes cancelled orders and pending/failed/refunded payments. Revenue is grouped by currency so different currencies are not combined into one misleading total.
- Replaced the Vendor Portal's static overview placeholders with live API data, recent orders, and links to the existing Orders and Business Settings pages.
- Added the missing `vendorAnalyticsRoute` import in the API entrypoint. The analytics route was mounted there but its import was absent in the Phase 12 snapshot.

## Verification

- All 15 SQL migrations applied successfully in an in-memory SQLite database with foreign keys enabled and a stub Better Auth `user` table.
- Schema checks confirmed the tables and columns referenced by the new overview queries exist.
- The changed TypeScript/TSX files passed TypeScript `transpileModule` syntax checks.
- Full workspace typecheck, API test suite, browser test, and live D1 integration test remain pending because the dependency tree is not installed in this working snapshot. The known dependency/typecheck blocker remains on hold.
- No production migration, deployment, or live payment operation was performed.

## Remaining platform integration work

1. End-to-end vendor onboarding and invitation acceptance tests, including replay/expiry and vendor-vs-admin separation.
2. Cross-tenant authorization tests for products, media, customers, orders, payments, analytics, domains and subscriptions.
3. Complete subscription entitlement enforcement for storage, staff seats and gated features; product limit enforcement alone is not sufficient.
4. Implement the Business Library module as a distinct vendor capability; it is still a placeholder and must not be conflated with the product catalogue.
5. Full customer journey tests covering storefront browsing, WhatsApp order creation, web checkout, payment verification, stock deduction/restoration and fulfilment.
6. Cloudflare custom-domain and Paystack sandbox/live-provider verification.
7. Clean install, full typecheck, API tests and production build before any release.

No production migrations or deployment are authorised by this phase record.
