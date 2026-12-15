# Phase 8 — Unified Ordering Engine (initial implementation)

## Implemented
- Added migration `0007_orders.sql` for vendor-scoped customers, orders and immutable order-item snapshots.
- Orders distinguish `ordering_channel` (`whatsapp` or `web`), `order_status`, and `payment_status`.
- Public `POST /api/storefront/:slug/orders` validates an active storefront, customer details, product ownership/availability, quantities, and currency. Prices are read from the database; client-submitted prices are ignored.
- Both ordering channels create records in the same orders/order_items tables.
- WhatsApp orders return a prefilled WhatsApp URL and order reference. The order remains pending until the vendor confirms it.
- Website checkout creates a pending order. Online payment collection is not integrated yet.
- Vendor order list/detail/status endpoints are protected by `requireVendor()` and scoped to the authenticated vendor membership.
- Vendor portal Orders page lists orders and permits owner/manager to update order and payment status. Staff can view but cannot update.
- Public storefront now has a cart and order form for both website and WhatsApp channels.

## Important limitations
- No Paystack/payment gateway integration, payment verification or automatic payment-state transitions yet.
- No stock quantity/reservation system, shipping rates, tax, discounts, refunds workflow, customer account login or email/SMS notifications.
- Orders do not reserve inventory. Vendors must confirm availability before fulfilling.
- WhatsApp is a continuation link after the order is recorded, not a WhatsApp API integration.
- No production migration or deployment performed.

## Verification
- Source and migration reviewed; run the full project install, typecheck, API tests and browser checkout tests before production use.

## Phase 8 continuation — Order lifecycle and history
- Added migration `0008_order_lifecycle.sql` with vendor-scoped `order_events` and database triggers recording order creation, order-status changes and payment-status changes.
- Vendor order detail now returns immutable item snapshots and event history.
- Order and payment status updates enforce explicit transition rules; completed orders require payment marked `paid` or `offline`.
- Vendor Orders UI now opens order details and displays item snapshots and lifecycle history.
- Payment statuses are still manually managed by authorized vendor members. This is not gateway verification and must not be represented as proof of a Paystack transaction.

## Verification for this continuation
- SQLite migration/trigger smoke test: pending in this snapshot.
- Typecheck/build and API/browser tests remain pending due to the previously identified dependency installation issue.
- No production migration or deployment performed.

## Inventory foundation (0009)

- `products.stock_quantity` is nullable: `NULL` means stock is not tracked; `0` means out of stock.
- Vendor product APIs accept and return `stock_quantity`; owner/manager write access follows existing membership permissions.
- Public order creation rejects tracked products with no stock and checks requested quantities before creating the pending order.
- Database triggers enforce sufficient stock at confirmation, deduct stock exactly when an order first becomes confirmed, and restore it when a confirmed/processing order is cancelled.
- Stock is deducted at vendor confirmation, not at initial order creation. Multiple pending orders can therefore compete for the same stock; the database prevents confirming more than the available quantity.
- Stock tracking remains optional. Payment integration, stock reservation/expiry, variants, and full concurrency/runtime testing remain future work.
