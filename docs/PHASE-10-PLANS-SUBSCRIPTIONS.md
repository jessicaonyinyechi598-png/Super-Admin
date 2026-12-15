# Phase 10 — Plans, subscriptions and entitlements (foundation)

## Implemented

- Central `plans` catalogue with editable plan metadata and nullable pricing.
- `plan_features` stores structured feature values per plan; application logic reads entitlements centrally rather than scattering plan names through the UI.
- `vendor_subscriptions` tracks the current plan, lifecycle status, billing interval, amount snapshot and period dates.
- `subscription_events` records administrative plan assignment events.
- `usage_records` provides a period-based usage ledger foundation.
- Existing vendors are assigned the free Basic plan during migration; a database trigger assigns Basic to vendors created afterwards.
- Super Admin API supports listing/creating/updating plans and assigning a plan to a vendor.
- Vendor API returns the current subscription and its feature entitlements.
- Admin Plans & Subscriptions page and vendor Plan & Subscription page are connected.
- Product creation enforces the current plan's `products.limit` entitlement. `-1` means unlimited.

## Seeded plan definitions

- Basic: free; standard storefront, WhatsApp orders, 50 products, 500 MB media, one staff account; web checkout and advanced analytics disabled.
- Growth: price intentionally unset; 500 products, 5 GB media, three staff accounts; web checkout enabled.
- Premium: price intentionally unset; unlimited products, 20 GB media, ten staff accounts; web checkout and advanced analytics enabled.

These are initial configurable entitlements, not validated commercial pricing or final promises. Adjust them through plan management before selling subscriptions.

## Deliberate limitations

- No vendor subscription payment collection, recurring billing, invoice generation, renewal automation, grace-period handling or payment-provider webhook is implemented in this increment.
- Plan assignment is currently a platform-admin operation and is not proof of payment.
- Product count is enforced at creation. Media storage, staff-seat, checkout and analytics entitlements are represented in the catalogue but still need enforcement at their respective service boundaries.
- Existing customer-to-vendor Paystack payments remain separate from future vendor-to-platform subscription billing.

## Verification

- SQLite smoke test applied migrations 0001–0014 successfully.
- Seed assertions: three plans and 21 feature records.
- Full TypeScript checks, API tests, D1 runtime tests and browser tests remain pending due to the previously identified dependency installation issue.
- No production migration or deployment was performed.

## Required environment / operator actions

No new secret is required for this foundation. Before collecting subscription payments, select a platform-owned payment arrangement, decide validated prices and tax/refund terms, and implement server-verified recurring or manual renewal handling. Do not reuse a vendor's customer-payment Paystack credentials for platform subscription billing.
