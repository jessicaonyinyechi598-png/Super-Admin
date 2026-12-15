# Phase 12 — Vendor Analytics Foundation

## Implemented in this source snapshot

- Added `GET /api/vendor/analytics?days=7|30|90`, protected by the authenticated vendor membership middleware. The vendor scope is derived from the verified membership; the request cannot select another vendor ID.
- Added a read-only Analytics page to the Vendor Portal.
- Summary metrics include order count, collected revenue, awaiting-payment count, completed paid/offline orders, cancelled orders, distinct recorded customers and repeat customers.
- Added daily order counts/revenue, channel breakdown (WhatsApp vs website), and top products by units sold.
- Revenue includes orders with `payment_status` `paid` or `offline`, excluding cancelled orders. Pending and failed transactions are not counted as revenue; refunded orders are not counted because their payment state is `refunded`.
- Analytics use order creation date for the selected 7/30/90-day period. Payment settlement date is not currently stored as an analytics dimension.
- Currency is taken from the orders in the selected period; the current storefront/order model is expected to use one currency per vendor. If a vendor has mixed currencies, totals must be separated before being shown as a single monetary figure.
- Customer metrics count vendor customer records; guest orders without a `customer_id` are excluded from customer counts.

## Verification performed

- All 15 migrations applied in an in-memory SQLite smoke test with the Better Auth `user` reference table stubbed.
- Analytics summary and top-product SQL were exercised against seeded order/customer/item data and returned expected values.
- Changed TypeScript/TSX files passed TypeScript transpilation syntax checks.

## Still outstanding

- Full TypeScript typecheck and frontend production build.
- API integration tests with the Cloudflare D1 test runtime.
- Browser testing with multiple vendor accounts and cross-tenant access attempts.
- Currency-safe reporting if multi-currency vendor stores are enabled.
- Date filtering based on payment settlement time, refunds/partial refunds, tax, discounts and delivery-fee reporting.
- No production migration or deployment was performed in this increment; no migration was required.
