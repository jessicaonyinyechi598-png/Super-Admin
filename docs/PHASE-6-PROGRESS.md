# Phase 6 — Vendor authentication and portal

## Progress delivered

This increment establishes onboarding records and the first API surface:

- `0005_vendor_onboarding.sql` adds `platform_settings`, `vendor_applications`, and `vendor_invitations`.
- Public registration defaults OFF and is controlled by a platform setting.
- `POST /api/vendor-onboarding/applications` accepts applications only when public registration is enabled. It creates no user, session, membership, or active vendor.
- `GET /api/vendor-onboarding/settings` reads onboarding settings for platform staff.
- `PATCH /api/vendor-onboarding/settings/public-registration` toggles public registration for users with `settings.manage`.
- `GET /api/vendor-onboarding/applications` lists applications for users with `vendors.view`.
- `POST /api/vendor-onboarding/invitations` creates a seven-day invitation with only a SHA-256 token hash stored in D1. The raw token is returned once to the authorised admin caller; email delivery and acceptance are not yet implemented.
- `POST /api/vendor-onboarding/invitations/:id/revoke` revokes an unused invitation.
- `POST /api/vendor-onboarding/invitations/validate` validates a raw token and returns limited invitation metadata; it does not consume the token or create a session.
- `POST /api/vendor-onboarding/invitations/accept` accepts a vendor-bound invitation, claims it before provisioning to prevent replay, creates a Better Auth credential account using Better Auth's password hasher, assigns the non-admin `vendor` role, and creates an active `owner` membership. The invitation token is treated as proof of access to the invited email; the account is marked email-verified on that basis. If provisioning fails, the handler attempts to remove a partially created user and restore the invitation for retry.
- `POST /api/vendor-onboarding/applications/:id/review` supports under-review, rejection, and approval. Approval creates a pending vendor/profile and initial status history, then links the application to that vendor. Owner account provisioning and membership creation are deliberately not implied.

## Security boundaries retained

- Better Auth public sign-up remains disabled globally; only an invitation holder can create a vendor identity through the controlled acceptance endpoint.
- Vendor identities are created with `role: 'vendor'`, which is intentionally not in `ADMIN_ROLES`; platform-admin middleware therefore rejects them. Membership authority is represented separately by `vendor_memberships.member_role`.
- Existing platform-admin middleware and mandatory 2FA behavior are unchanged.
- Vendor membership roles remain distinct from platform-admin roles.
- No vendor data API is exposed by this increment; vendor session identity and tenant middleware must be implemented before vendor self-service access.

## Verification status

- SQLite smoke test applied migrations `0001`–`0005` with foreign keys enabled successfully.
- Typecheck could not start because the supplied dependency tree has incomplete `@types` packages (TS2688).
- API TypeScript check attempted; blocked before source compilation by missing `@cloudflare/vitest-pool-workers` and `@cloudflare/workers-types` type definitions (TS2688).
- Endpoint tests, invitation acceptance/replay tests, and UI verification remain pending. The account-provisioning path relies on Better Auth's internal adapter, matching the existing first-admin setup pattern; it still needs a runtime integration test against the installed Better Auth version.
- No production migration or deployment was run.

This is a progress increment, not Phase 6 completion.


## Vendor authentication boundary (implemented in source snapshot)

- Added `requireVendor()` middleware: requires a Better Auth session, a server-owned `role = vendor`, and an active membership for the requested `X-Vendor-ID` context.
- The selected vendor ID is only a selector; access is granted only after a database membership lookup for the authenticated user.
- Suspended/rejected/archived vendor records and non-active memberships are denied. Pending and awaiting-information vendors can access the workspace for onboarding.
- Added `GET /api/vendor/me` to list the signed-in vendor account's own active memberships.
- Added `GET /api/vendor/workspace` to return the verified vendor workspace profile.
- Future vendor-owned routes must use `requireVendor()` and `c.get('vendor').vendorId`; never trust vendor IDs from body/query data.
- This is API groundwork, not the vendor portal UI or vendor product CRUD integration.

## Vendor portal UI foundation (implemented in source snapshot)

- Added a vendor-only route boundary at `/vendor`; it checks the Better Auth session and requires the server-owned `role = vendor` value. It is a UI convenience, not the security boundary; protected APIs still enforce `requireVendor()`.
- Added a separate vendor workspace shell and navigation for Overview, Products, Orders, Customers, Business Library, and Business Settings. The Super Admin routes and shell remain separate.
- Added workspace selection for users with multiple active vendor memberships. The selected ID is sent only as `X-Vendor-ID`; the API membership lookup remains authoritative.
- Added a vendor overview showing the business profile, membership role, and pending/onboarding status. Login now directs vendor identities to `/vendor` by default while preserving explicit return paths.
- Products, orders, customers, library, and settings currently display clear not-yet-connected states. Existing product APIs remain Super Admin-protected; vendor-scoped product/media CRUD is not claimed as complete.

## Current verification checkpoint

- Admin build attempted with `npm run build -w @platform/admin`.
- Build is blocked before source compilation by the incomplete dependency tree: `TS2688 Cannot find type definition file for 'vite/client'`.
- This is consistent with the previously recorded missing Cloudflare type packages. No source-level typecheck result is available yet.
- No production migration or deployment was run.

This remains a Phase 6 progress increment, not Phase 6 completion.

## Vendor-scoped product and media management (implemented in source snapshot)

- Added `/api/vendor/products` routes protected by `requireVendor()`. The vendor ID is always derived from the authenticated membership context; request bodies and query strings cannot select another tenant.
- Added vendor-scoped product listing, creation, editing, soft archival, category listing/creation, media listing/upload, protected media content retrieval, and product-media attachment/removal.
- Vendor `owner` and `manager` memberships can create/edit/archive products and upload/attach media. `staff` memberships are read-only for this first increment.
- Added the Vendor Portal Products page with catalogue search, product creation/editing, price, SKU, category, availability, description, single media upload/attachment, and archive actions.
- Existing Super Admin product routes and permissions remain unchanged.

Verification:
- `npm run build` attempted; TypeScript stopped before source compilation because `vite/client` type definitions are missing from the supplied dependency tree (TS2688).
- Vendor product API tests and browser workflow tests have not yet been run. Treat this as implemented source, not verified runtime behavior.
- No migration, production deployment, or production data change was performed.

Remaining in Phase 6: vendor profile/settings editing, category editing/archival, richer media library/management, order/customer/library modules, membership role management, and full automated tenant-isolation tests.


## Vendor business profile and settings
- Added authenticated `PATCH /api/vendor/workspace` for vendor profile updates.
- Vendor identity is derived from the verified membership middleware; no vendor ID is accepted from the body.
- Only owner and manager memberships may edit; staff can view.
- Editable fields: owner/contact name, business name, phone, WhatsApp, category, Instagram and location.
- Email remains read-only and storefront activation remains controlled by platform status.
- Vendor Portal Business Settings page is connected to the API.
- Runtime verification remains pending because the working dependency installation is incomplete.


## Phase 8 — Payments foundation (source implementation)

Paystack integration foundation added in `docs/PHASE-8-PAYMENTS.md`: vendor-owned encrypted credentials, payment initialization, server-side amount/currency/reference verification, webhook signature validation and storefront callback verification. Sandbox and production verification remain outstanding.
