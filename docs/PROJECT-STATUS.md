# Project status ledger

**Baseline:** `Business-Library-Phase5-tested-source.zip` supplied in this conversation. This ledger describes that snapshot, not a live GitHub/Codespaces checkout.

Status meanings:
- **Implemented:** relevant source is present. This does not automatically mean runtime verification passed.
- **Verification pending:** source exists, but the required automated/integration checks have not passed or have not been run.
- **Not started:** no implementation is present in this snapshot.

## Phase ledger

| Area | Implementation status | Verification / outstanding work |
|---|---|---|
| Monorepo, shared package, React admin, Hono Worker, D1/R2 bindings | Implemented | Repeat clean install, typecheck and build |
| Platform-admin authentication and security | Implemented | Re-run auth/security tests and verify deployment configuration |
| Vendor management API and UI | Implemented per prior delivery record | Re-run API tests and UI build |
| Admin management and role visibility | Implemented per prior delivery record | Re-run API tests and UI build |
| Product/category/media schema and API | Implemented | Run product tests and tenant-boundary tests |
| Product/media Super Admin UI | Implemented | Run typecheck/build and browser workflow checks |
| Vendor-scoped product/media API and Vendor Portal catalogue | Implemented in source snapshot | Run API tests, tenant-isolation tests and browser workflow checks |
| R2 upload and protected media retrieval | Implemented in source | Real R2-compatible upload/retrieval integration test pending |
| Vendor onboarding records, application intake/review, invitation creation/validation/revocation | Partially implemented | API tests and workflow verification |
| Invitation claim and vendor identity provisioning | Implemented in source | Better Auth/D1 integration and replay tests pending |
| Vendor session boundary, tenant middleware and portal | Implemented in source snapshot | Runtime/API/browser verification pending |
| Public storefront | Implemented in source snapshot | Typecheck/build, API integration and browser testing pending |
| Unified WhatsApp/web orders and checkout | Implemented in source snapshot | Payment integration and full runtime verification pending |
| Custom domains | Source foundation implemented | Cloudflare API, DNS, SSL and production validation pending |
| Plans/subscriptions/entitlements | Foundation implemented; product limit enforced | Billing, renewals and storage/staff/feature enforcement pending |
| Bespoke storefront service | Shared-API integration and exact-origin CORS foundation implemented | Bespoke frontend delivery and end-to-end verification pending |
| Analytics/growth features | Vendor analytics source implemented | Full API/browser tests and currency/date edge-case review pending |

## Evidence and limitations at baseline

- Migrations `0001`–`0004` were previously executed against in-memory SQLite with foreign keys enabled; the recorded result was successful. Re-run in the current environment as part of verification.
- `apps/api/src/routes/products.test.ts`, `vendors.test.ts`, and `admins.test.ts` are present. Test presence is not a passing test result.
- Earlier dependency-based checks were blocked by incomplete/unusable dependencies (`TS2688` missing type definitions and Vitest permission failure). This did not establish that the source itself passes or fails compilation.
- No live R2 integration result is recorded.
- No production migration or deployment is included or authorised.

## Immediate next actions

1. Install dependencies from the committed lockfile in a clean environment.
2. Run all API tests, workspace typechecks and the admin production build; record exact commands and outputs.
3. Fix source-level failures, if any, before adding Phase 6.
4. Continue Phase 6: implement invitation claim and secure account provisioning, vendor identity/membership authorisation, then vendor portal UI.
5. Add tests proving vendor accounts cannot access platform-admin routes and cannot read or mutate another vendor's records.

## Change log

- 2026-12-08: Created this ledger from the supplied Phase 5 source snapshot; corrected Phase 5 completion, architecture and database documentation to distinguish implemented work from future work and unverified work.

## Phase 6 progress (2026-12-08)

**Implemented in this working snapshot — onboarding data/API foundation only:**
- Added migration `0005_vendor_onboarding.sql` for platform-controlled settings, vendor applications, and hashed vendor invitation tokens.
- Public registration is disabled by default (`vendor_public_registration_enabled=false`).
- Added public application intake. It validates required identity/business fields, rejects duplicate active applications/vendor emails, and creates an application only; it does not create an authenticated user or activate a vendor.
- Added Super Admin endpoints to read/toggle public registration, list applications, create seven-day invitations, and revoke unused invitations.
- Added `settings.manage` to the shared permission map for platform administrators; support remains read-only.
- Mounted the onboarding API at `/api/vendor-onboarding`.

**Verification:**
- SQLite migration smoke test: migrations `0001`–`0005` all applied successfully with foreign keys enabled; the two onboarding settings seeded with public registration `false` and approval required `true`.
- Workspace TypeScript verification remains blocked before compilation by the supplied `node_modules` containing incomplete `@types` packages (TS2688 for babel, chai, node, react, etc.). This is an environment/dependency issue, not a passing typecheck.
- API test suite and browser flow have not yet been run for these endpoints.
- API TypeScript check attempted again; blocked before source compilation by missing `@cloudflare/vitest-pool-workers` and `@cloudflare/workers-types` type definitions (TS2688).

**Still outstanding in Phase 6:**
- Vendor-specific session validation and membership-derived tenant middleware. Vendor account role is set to the non-admin value `vendor`; membership roles remain in `vendor_memberships.member_role`.
- Separate vendor portal UI and vendor-scoped product/media APIs.
- Application review currently converts approval into a pending vendor/profile; owner account creation and membership linking remain outstanding.
- Vendor-specific middleware deriving tenant scope from the authenticated user's active membership (never from client-supplied vendor IDs).
- Separate vendor portal app, dashboard, profile/settings, and vendor-scoped product/media endpoints.
- Automated tests for public-registration flag, duplicate applications, invitation expiry/revocation/replay, vendor-vs-admin access, and cross-tenant isolation.

No production migration or deployment was performed.


Phase 6 update: vendor session/membership boundary and vendor workspace identity endpoints are implemented in the current source snapshot. Vendor portal UI and vendor-scoped product/order endpoints remain outstanding. Runtime verification remains blocked by the missing Cloudflare type-definition dependencies noted in the handoff.

## Phase 6 — Vendor portal UI foundation (2026-12-08)

Implemented in source snapshot:
- Vendor-only portal routes and shell are now present inside the existing frontend build, separate from the Super Admin shell and route guard.
- Vendor login defaults to `/vendor`; authenticated vendor membership selection and workspace profile loading use the vendor API endpoints.
- Overview shows business profile, membership role, and pending status messaging.
- Products, orders, customers, Business Library, and settings navigation are present but explicitly marked as not yet connected. Vendor-scoped product/media CRUD remains outstanding.

Verification:
- `npm run build -w @platform/admin` was attempted and stopped before source compilation because `vite/client` type definitions are missing from the supplied dependency tree (TS2688).
- API typechecking and tests remain pending for the same incomplete-dependency environment.
- No production migration or deployment was performed.

## Phase 6 — Vendor product/media integration (2026-12-08)

Implemented in the working source snapshot:
- Added vendor-scoped product/media API routes mounted at `/api/vendor/products`; all routes use the vendor session/membership middleware and derive the tenant ID from the verified membership.
- Added product list/create/edit/archive, category list/create, media list/upload/protected retrieval, and product-media association operations.
- Owner/manager memberships can write; staff is read-only for this increment.
- Replaced the Products placeholder in the Vendor Portal with a working catalogue UI for search, product create/edit, pricing, category, availability, description, optional media upload/attachment, and archive.

Verification remains pending: `npm run build` stops before source compilation due missing `vite/client` in the supplied dependency installation. API tests and browser checks have not been run. No production deployment or production migration was performed.


### Phase 6 latest increment
Vendor business profile/settings UI and API implemented in source. Owner/manager may update business contact/profile fields; staff is read-only. Account email and vendor activation state are not vendor-editable. Build and API verification remain pending due missing dependencies in the working environment.

## Phase 7 — Public storefront interface (latest increment)
- Added a public customer storefront route at `/s/:slug` in the existing React app.
- Store page loads public storefront data, supports product search/category filtering, product detail modal, and WhatsApp enquiry links.
- Added public media delivery restricted to media attached to products in an active storefront; vendor media library objects remain private.
- Responsive storefront styling added; storefront theme customization and cart/website checkout are not part of this increment.
- Verification remains blocked by incomplete local dependencies (`vite/client` missing); no build, browser test, API test, migration deployment, or production deployment is claimed.


## Phase 8 — Initial unified ordering engine

Implemented in source snapshot: migration 0007, public order creation for web/WhatsApp, shared order records and item snapshots, vendor order list/detail/status APIs, vendor portal order management, and storefront cart/checkout UI. Payment gateway integration, inventory reservation, fulfillment/shipping, notifications and full runtime verification remain outstanding. No production migration/deploy.

### Phase 8 continuation — Order lifecycle
- Added `0008_order_lifecycle.sql` for order event history and automatic event recording on create/status changes.
- Vendor order detail includes item snapshots and lifecycle events.
- API validates order/payment transitions and blocks completion before payment is marked paid/offline.
- Vendor order UI includes order detail/history view.
- Typecheck, integration/browser tests, and production migration remain pending.


### Phase 8 continuation — Inventory foundation
- Added `0009_inventory.sql` with nullable `products.stock_quantity` (NULL means untracked stock).
- Vendor product create/edit/list APIs and Vendor Portal catalogue now expose stock quantity.
- Public storefront hides tracked products with zero stock; public order creation checks tracked stock and requested quantity.
- Database triggers enforce stock availability when vendors confirm orders, deduct stock at confirmation, and restore stock when a confirmed/processing order is cancelled.
- SQLite migration/trigger smoke test passed for deduction, cancellation restoration, and insufficient-stock rejection.
- Full API tests, TypeScript/build checks, D1 runtime testing and browser testing remain pending. No production migration or deployment.


## Phase 8 — Customer and Fulfilment Management (source implementation)
- Added vendor-scoped customer directory, customer order history and private internal customer notes.
- Added delivery/pickup fulfilment fields, controlled fulfilment transitions and fulfilment event history.
- Added Vendor Portal Customers page and fulfilment controls in order details.
- Migration 0010 passed SQLite in-memory smoke test. Full typecheck/API/browser verification remains pending; no production migration/deploy.
See `docs/PHASE-8-CUSTOMER-FULFILMENT.md`.


## Phase 8 — Payments foundation (source implementation)

Paystack integration foundation added in `docs/PHASE-8-PAYMENTS.md`: vendor-owned encrypted credentials, payment initialization, server-side amount/currency/reference verification, webhook signature validation and storefront callback verification. Sandbox and production verification remain outstanding.


## Phase 9 — Domain management (foundation)

Implemented in source: custom-domain claim records, TXT ownership verification, vendor domain listing/removal, platform-admin activation gate, and active-hostname resolution. Cloudflare for SaaS attachment, DNS routing, SSL provisioning/webhooks, and production validation remain outstanding. Migration `0012_storefront_domains.sql` passed a SQLite smoke test with a Better Auth `user` table stub. Typecheck and integration tests remain pending.

## Phase 9 — Cloudflare for SaaS integration (source implementation)
- Added server-side Cloudflare custom-hostname create/read/delete adapter.
- Added admin provisioning and status-sync endpoints; vendor removal deletes the provider hostname before local removal.
- Added migration `0013_cloudflare_saas.sql` for provider hostname ID/state, last-sync timestamp, and validation records.
- Domain activation now requires vendor TXT ownership verification, Cloudflare hostname `active`, certificate `active`, and public CNAME matching the configured SaaS target.
- Requires Cloudflare for SaaS enabled, fallback origin and CNAME target configured, plus Worker secrets/vars documented in `docs/PHASE-9-CLOUDFLARE-SAAS.md`.
- Migrations 0001–0013 passed SQLite in-memory smoke test; changed TypeScript files passed syntax transpilation only. Full typecheck, Cloudflare API calls, DNS/certificate tests, browser tests and production deployment remain outstanding.


## Phase 10 — Plans and subscriptions foundation (2026-12-09)

Migration 0014 adds plans, plan features, vendor subscriptions, subscription events and usage records. Existing and newly created vendors receive the free Basic plan. Super Admin can manage plan definitions and assign plans; vendors can view their assigned plan and entitlements. Product creation enforces the configured product limit. Paid plan prices remain unset pending validation. Subscription payment collection, renewals and other feature-limit enforcement are not yet implemented. SQLite migration smoke test through 0014 passed; full typecheck, API tests and browser tests remain pending. No production migration or deployment.


## Phase 11 — Bespoke storefront integration (2026-12-09)

Implemented in this source snapshot:
- Added migration `0015_bespoke_storefront_integrations.sql` with one integration configuration per vendor/storefront and a default standard mode.
- Added owner-controlled Vendor Portal settings for standard vs bespoke presentation and one exact HTTPS external origin.
- Added a developer handoff page showing the shared public catalogue, order and payment-initialization endpoints.
- Added exact-origin, public-only CORS for configured bespoke storefront origins; no wildcard or credentialed CORS is enabled.
- Added integration mode to the public storefront response.
- Bespoke storefronts continue to use the existing shared vendor products, inventory, customers, orders and payment settings.

Verification: migrations `0001`–`0015` applied successfully in an in-memory SQLite smoke test after creating the Better Auth `user` reference table. Full TypeScript checks, API integration tests, browser tests and a live bespoke frontend connection have not been run. No production migration or deployment was performed.

## Phase 12 — Vendor analytics foundation (2026-12-09)

Added a vendor-scoped, read-only analytics API and Vendor Portal Analytics page. Supports 7/30/90-day summaries, paid/offline revenue, order counts, completion/cancellation/payment follow-up, distinct/repeat recorded customers, daily order activity, WhatsApp vs website channel comparison, and top products by units sold. Revenue excludes cancelled orders and only counts paid/offline payment states. Analytics date basis is order creation date. All migrations 0001–0015 and seeded analytics SQL smoke tests passed; changed TS/TSX files passed syntax transpilation. Full typecheck, API integration/browser testing, and production deployment remain outstanding. See `docs/PHASE-12-ANALYTICS.md`.

## Phase 13 — Platform integration increment (2026-12-09)

Connected the Vendor Portal overview to live tenant-scoped commerce data. Added `/api/vendor/overview` for product/order/customer counts, open orders, 30-day paid/offline revenue grouped by currency, and recent orders. Replaced static dashboard placeholders with live values. Also corrected the missing `vendorAnalyticsRoute` import in the API entrypoint.

Verification: all 15 migrations applied in-memory; required schema columns checked; changed TS/TSX files passed syntax transpilation. Full typecheck/API/browser tests remain pending because dependencies are absent. No production migration/deploy. See `docs/PHASE-13-INTEGRATION.md`.

## Phase 14 — Business Library (2026-12-09)

Added vendor-owned reusable content records and a Vendor Portal screen for captions, product copy, FAQ answers, policies, promotions and notes. Supports search, type filtering, create/edit/archive and copy-to-clipboard. Owner/manager memberships can write; staff can read. API tenant scope is derived from the authenticated vendor membership. This is an optional organisation tool, not a claim that content storage is a validated primary vendor pain point or a customer-acquisition solution. Migration `0016_business_library.sql` added. Runtime migration/API/typecheck/build/browser verification remains pending because dependencies are not installed in this snapshot. No production migration/deploy.


## Stabilisation release (Phase 15) — vendor onboarding and portal reliability (2026-12-09)

**Defects found by inspecting the source (not the docs) and fixed**
1. **No storefront could ever go live.** Nothing in the codebase set `storefronts.status = 'active'`, yet the public storefront and order endpoints require it. Added `POST /api/vendors/:id/storefront-status` (permission `vendors.status`, audited, refuses go-live unless vendor is active, has a WhatsApp number and ≥1 priced available product).
2. **Invitations were unusable end to end.** Backend existed, but there was no admin UI, no accept page, and no delivery. Added: invitation email (Brevo) with copyable/WhatsApp link fallback, `/accept-invitation` public page (token read from the URL fragment, cleared from history), invitation list/revoke UI, one live link per vendor (re-issue revokes the previous), duplicate-owner and existing-account guards, activity-log entries.
3. **Vendor Products page crashed** (`stock`/`setStock` state was never declared) and **Customers page crashed** (`money` helper undefined). Both fixed.
4. Public storefront listed zero-stock products that the order endpoint then rejected; listing now hides them (matches Phase 8 docs).
5. Unauthenticated `invitations/validate` returned the internal `vendor_id`; removed.
6. Password-reset/verification emails said “admin”; wording made neutral because vendors share the flow.
7. Removed dead `VendorComingSoon` placeholder and a stray `src/env.ts.tmp`.

**Added**
- `0017_invitation_delivery.sql` (additive: `sent_at`, `delivery_method`, `send_error`).
- Evidence-based onboarding checklist (`GET /api/vendors/onboarding`, `GET /api/vendors/:id/onboarding`), Super Admin *Vendor onboarding* page and per-vendor *Onboarding* tab. Steps: business info, invitation sent, account activated, access verified (successful owner sign-in recorded), WhatsApp, products, storefront live, ordering tested, ready for handover.
- Vendor Portal overview shows storefront link/state.
- `docs/VENDOR-ONBOARDING.md` procedure; `APP_URL` optional binding.

**Verification actually performed in the authoring environment**
- All 17 migrations applied to in-memory SQLite with foreign keys ON: **pass**.
- `npm run verify:sql` (`apps/api/scripts/verify-onboarding-sql.mjs`): two-vendor scenario over the real migrations and the exact route SQL — **36 of 36 checks pass** (single-use/expired/revoked invitations, membership and login evidence, readiness steps, tenant-scoped reads/updates, cross-tenant FK rejection, stock deduction/restore/insufficient-stock, zero-stock hiding).
- Syntax-level transpile of every changed/new `.ts`/`.tsx` file with esbuild: pass. Lenient `tsc` scan for undefined identifiers: clean after the two fixes above.

**NOT verified (could not run here: no `node_modules`, no network)**
- `npm install`, full strict `npm run typecheck`, `npm run build`, existing vitest suites, and the new `apps/api/src/routes/onboarding.test.ts` (HTTP-level two-vendor journey, written but **not executed**).
- Real Better Auth sign-in/cookie flow, invitation email via Brevo, R2 upload/retrieval, Paystack, browser UI behaviour.
- Nothing was deployed and no production migration was applied.

## Phase 16: Feature registry and entitlement enforcement (2026-12-15)
Migration `0018_feature_registry.sql`; `entitlements.ts`, `feature-gate.ts`, `routes/features.ts`; server-side gates on all vendor
modules and public ordering/storefront; Super Admin *Features* tab; Vendor Portal navigation and route guard. Web checkout is now
enforced (existing users grandfathered by override). Verified: `verify:entitlements` 42/42, `verify:sql` 36/36, syntax transpile.
Not verified: install, strict typecheck, build, vitest (incl. new `features.test.ts`), browser. See `docs/PHASE-16-FEATURE-ENTITLEMENTS.md`.
