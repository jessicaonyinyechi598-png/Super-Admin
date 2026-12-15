# Architecture

## Product direction

Build one shared commerce platform that allows multiple vendors to manage their businesses independently, operate their own storefronts, and receive customer orders through shared infrastructure. The initial market is hair vendors; the architecture should remain reusable for other vendor categories.

Each vendor gets a private workspace and a standard storefront by default. A bespoke storefront, when commissioned, must connect to the same vendor data, product catalogue, inventory, customers, and orders rather than becoming a separate commerce system.

## Target system shape

```text
Super Admin app ─────┐
Vendor Portal app ───┼── HTTPS ──> Shared API (Hono on Cloudflare Worker)
Public Storefront ──┘                 ├─ D1: accounts, vendors, catalogue, orders
                                     ├─ R2: private vendor media
                                     └─ shared commerce and storefront services
```

The repository serves the Super Admin and Vendor Portal React experiences alongside a Hono API. The standard public storefront UI and shared public catalogue/order APIs are present in the supplied source snapshot. A bespoke customer-facing frontend is delivered separately and can consume the same public APIs through a configured HTTPS origin.

## Target interfaces

- **Platform administration:** platform staff manage vendors, approvals, plans, platform settings, and operational activity. Platform roles remain separate from vendor roles.
- **Vendor portal:** a logged-in vendor manages only the businesses they are authorised to access: profile, products, media, orders, customers, storefront settings and (later) staff.
- **Customer storefront:** public product browsing and ordering. A standard storefront is provisioned by default; optional custom designs use the same backend.

## Core services

1. **Identity and access:** Better Auth sessions; distinct platform-staff and vendor-membership authorisation.
2. **Vendor lifecycle:** public registration and invitation onboarding share validation and approval rules. Public registration can be switched on/off by Super Admin. Invitations are unique, expiring and single-use.
3. **Catalogue and media:** vendor-scoped products, categories and media. R2 remains private; API checks authorisation before upload or retrieval.
4. **Storefront engine:** standard templates and configuration, with hostname resolution to a vendor storefront.
5. **Commerce engine:** shared cart/checkout/order services. WhatsApp and website checkout both create records in the same order system.
6. **Platform plans:** central plan entitlements and usage limits enforced by the API, introduced after core commerce works.

## Ordering rules

- `ordering_channel` (`whatsapp` or `web`), `order_status`, and `payment_status` are separate concepts.
- WhatsApp ordering creates a pending order intent with a reference and prepared message before opening WhatsApp; vendor staff reconcile/confirm it after the conversation.
- Website checkout creates an order with its own payment state.
- Order items snapshot product names, prices and relevant details at purchase time so later catalogue edits do not rewrite history.

## Tenant isolation and roles

D1 does not provide row-level security. Every vendor-owned record must carry `vendor_id`; every vendor API must derive permitted vendor scope from the authenticated membership, not trust a client-supplied vendor ID. Use composite foreign keys where appropriate and test cross-tenant access explicitly.

Platform roles currently defined in `packages/shared` are `super_admin`, `admin`, and `support`. They are not vendor roles. Future vendor roles are separate (`vendor_owner`, `vendor_manager`, `vendor_staff`) and must never inherit platform-admin privileges. The existing admin middleware currently authorises platform admins only; do not weaken or repurpose it for vendor sessions.

## Current implementation versus target

- Implemented in this snapshot: Better Auth-based platform-admin authentication, admin 2FA/security controls, vendor management, admin management, product/category/media API and Super Admin product UI.
- Implemented but not fully verified: Phase 5 R2 upload and protected media retrieval.
- Implemented in source but awaiting full verification: vendor onboarding/invitations, vendor authentication boundary, vendor portal foundation, vendor product/media and business settings, storefront provisioning and public catalogue API.
- Implemented in source but awaiting full verification: public storefront UI, cart/checkout, shared WhatsApp/web ordering, Paystack integration foundation, domain management, plan/subscription foundation, and bespoke storefront API integration. Live payment, DNS/SSL, full typechecks, integration tests and production deployment remain outstanding.

## Implementation roadmap

| Phase | Scope | Status in supplied snapshot |
|---|---|---|
| 1–2 | Platform foundation and vendor management API | Implemented; verification should be repeated |
| 3 / 3.5 | Super Admin vendor UI and vendor lifecycle | Implemented according to prior delivery record; re-verify with full build/tests |
| 4 | Admin management and role visibility | Implemented according to prior delivery record; re-verify with full build/tests |
| 5 | Product catalogue and media foundation | Implemented in source; full verification pending |
| 6 | Vendor registration, invitations, authentication, approval and portal | Implemented in source; verification pending |
| 7 | Standard storefront engine | Public storefront UI and catalogue API implemented in source; verification pending |
| 8 | Unified WhatsApp and web ordering/checkout | Initial ordering, inventory, fulfilment and Paystack foundations implemented in source; verification pending |
| 9 | Platform subdomains and optional custom domains | Domain and Cloudflare for SaaS API foundations implemented; live edge/DNS/SSL validation pending |
| 10 | Plans, subscriptions and API-enforced entitlements | Plan/subscription foundation and initial product limit enforcement implemented; billing/renewals and full entitlement enforcement pending |
| 11 | Bespoke storefront service on shared backend | Shared-API integration and exact-origin CORS foundation implemented; bespoke frontend delivery and end-to-end verification pending |
| 12 | Analytics and growth features | Not started |

## Deployment and migration safety

Local development and tests may use local D1/R2 resources. Production migrations and deployments require explicit approval. Do not treat the presence of a migration file as proof it has been applied to any target database.


## Custom storefront domains (Phase 9 foundation)

Custom hostnames are stored in `storefront_domains`, linked to one storefront and vendor. Ownership is established through a DNS TXT challenge. Vendor ownership verification is separate from platform activation and SSL readiness. Public host resolution requires a verified, active domain with SSL marked active, plus an active storefront and vendor. Cloudflare for SaaS provisioning and production edge configuration remain deployment tasks.

## Bespoke storefront integration (Phase 11)

A bespoke customer-facing website is an alternate presentation layer over the existing vendor storefront and commerce services. It does not receive a separate product database, order database, customer database, payment credential store, or inventory engine. The vendor owner configures an exact HTTPS external origin in `storefront_integrations`; public catalogue and order APIs remain keyed by the platform storefront slug. The API grants browser CORS access only to that configured origin. Public websites must use public storefront endpoints; vendor portal endpoints and Paystack secret credentials must never be embedded in customer-facing code. The standard platform storefront remains available as a fallback.
