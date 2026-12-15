# Phase 16: Feature registry and entitlement enforcement

## Why this phase
The brief's central requirement is that the Super Admin controls which features each vendor has, and that the
**backend enforces it**. Before this phase only `products.limit` was enforced; the plan flags
(`orders.web_checkout`, `analytics.advanced`, ...) were stored but ignored, and there was no per-vendor control.

## Model
* `feature_registry` (migration 0018): key, name, description, category, kind (`boolean` | `limit`), status
  (`available` | `beta` | `planned` | `deprecated`), `is_core`, default value, `min_member_role`, `module_version`,
  `enforced`. Modules are added by a **versioned migration that inserts registry rows**; no code upload.
* `feature_dependencies`: a feature is off while anything it requires is off (cascades through chains).
* `vendor_feature_overrides`: per-vendor Super Admin setting, with reason and actor.
* Resolution (`apps/api/src/entitlements.ts`): **override > plan > registry default**. Core features are always on.
  `planned` features can be entitled in advance but are never effective until the module ships (flip status in a migration).
  Malformed stored values fail closed. No active subscription falls back to registry defaults.

## Enforcement (server-side)
`requireFeature(key)` (`feature-gate.ts`) runs after `requireVendor()` (tenant comes from membership) and returns
`403 feature_not_enabled`. Gated: products/media/categories (`products`, plus `products.limit` and
`media.storage_mb` caps), orders, customers, analytics (`analytics.basic`), Business Library, payment settings
(`orders.web_checkout`), custom domains, custom website integration. Public routes: order creation requires
`orders` + the channel feature and a servable storefront; storefront data and media require `storefront.standard`
(or bespoke mode + `storefront.bespoke`); Paystack initialisation requires `orders.web_checkout`; bespoke CORS origin
is honoured only while `storefront.bespoke` is on. Paystack verify/webhook stay open so existing payments reconcile.
The Vendor Portal overview omits counts for modules the vendor lacks.

## Super Admin
Vendor detail > **Features** tab: effective state, source (plan / vendor setting / default / core), reason when off,
enable/disable, set limit, reset to plan. API: `GET /api/features`, `GET|PUT|DELETE /api/features/vendors/:vendorId[/:key]`
(admin session only; `vendors.view` / `vendors.edit`; every change audited in `vendor_activity_logs`).
Plan editing now rejects unknown feature keys and wrongly-typed values.

## Vendor Portal
`GET /api/vendor/features` drives the navigation; `RequireFeature` shows a "not included in your plan" panel for direct URLs.
This is convenience only; the API gate is the control.

## Behaviour changes to be aware of
* **Web checkout is now enforced.** Basic plan lists it as off. Vendors already using online payments or web orders get a
  visible "grandfathered" override in the migration; Super Admin can remove it.
* A vendor with no active subscription now gets the registry product limit (50) instead of unlimited.
* `analytics.advanced`, `reviews`, `staff.accounts` are `planned` (no module yet) and are recorded, not enforced.

## Verification performed
* `npm run verify:entitlements`: **42 / 42 pass**. Applies all 18 migrations to SQLite (FKs on), runs the real
  `entitlements.ts` through a D1 adapter: precedence, plan A vs B example, tenant isolation of overrides, dependency
  cascade, core immutability, fail-closed, FK/cascade, grandfathering, registry/`FEATURE_KEYS` parity, and static
  coverage that every vendor router carries a gate.
* `npm run verify:sql`: 36 / 36 pass (unchanged).
* All changed TS/TSX files transpile without syntax errors.

## NOT verified
`npm install`, strict `tsc`, `npm run build`, all vitest suites including the new `features.test.ts` (HTTP-level:
direct-call 403, vendor B untouched, admin/vendor boundary, public ordering channels, limits, audit rows), browser UI,
real Better Auth sessions. Nothing deployed; no production migration applied.

## Next phase
Phase 17: analytics event collection (storefront visits, product views, WhatsApp-click events, with measured vs
estimated labelling), Super Admin platform-wide and per-vendor analytics, then ship `analytics.advanced` on top of it.
