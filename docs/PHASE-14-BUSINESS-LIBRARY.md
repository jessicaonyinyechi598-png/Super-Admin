# Phase 14 — Vendor Business Library

## Delivered in this source snapshot

- Added migration `0016_business_library.sql` for vendor-owned reusable content records.
- Added vendor-scoped API at `/api/vendor/library` to list/search/filter, create, update and archive records.
- Added the Vendor Portal Business Library screen with content types for social captions, product copy, FAQ answers, policies, promotions and business notes.
- Added search across title/content/tags, type filtering, copy-to-clipboard, editing and archive actions.
- Owner and manager memberships can create/update/archive. Staff memberships can view and search only.
- Tenant scope is derived by `requireVendor()` from the authenticated membership. The API does not accept a vendor ID from the request body or query to select the tenant.

## Product scope note

This is an optional reusable-content workspace. It does not assume that media organisation or content storage is a validated primary customer problem, and it does not claim to solve customer acquisition or conversion. It does not publish content to social platforms or automatically send messages.

## Verification status

- Source route and UI are present and wired into the app.
- `git diff --check` and migration structure review: pending execution in a dependency-capable environment.
- SQLite migration smoke test: pending.
- API tests, typecheck, frontend build and browser workflow: pending; this snapshot has no installed `node_modules`.
- No production migration or deployment was performed.
