# Phase 8 — Customer and Fulfilment Management

## Implemented in this source snapshot

- Migration `0010_customer_fulfilment.sql` adds vendor-scoped customer internal notes and order fulfilment fields: fulfilment status, delivery/pickup method, delivery fee, courier, tracking reference, fulfilment note, dispatch timestamp and delivery/collection timestamp.
- Adds `fulfillment_events` history and a database trigger recording fulfilment status changes.
- Adds authenticated vendor customer directory and detail endpoints under `/api/vendor/customers`.
- Customer directory is tenant-scoped and supports search by name, phone or email, order count and last order date.
- Customer detail returns that vendor's order history only. Owner/manager can update private internal customer notes; staff is read-only.
- Adds a Vendor Portal Customers page with search, customer details, order history and private team notes.
- Adds a vendor order fulfilment endpoint `PATCH /api/vendor/orders/:id/fulfillment` with role checks and allowed status transitions.
- Vendor order detail now includes fulfilment event history and the Orders UI exposes fulfilment status updates.

## Fulfilment states

`pending -> preparing -> ready -> dispatched -> delivered`

For pickup orders, `ready -> pickup_ready -> collected`. Orders can be cancelled at permitted pre-delivery stages. Fulfilment status is separate from the commercial order status and payment status.

## Important limitations

- This is fulfilment tracking, not a shipping-provider integration. Courier and tracking fields are manually entered through the API for now.
- Delivery fee is stored separately; checkout calculation and vendor shipping-rate configuration are not implemented.
- No customer accounts, automated email/SMS/WhatsApp notifications, refunds, or carrier webhooks.
- No production migration or deployment performed.

## Verification

- All SQL migrations `0001` through `0010` passed a SQLite in-memory migration smoke test with a minimal Better Auth `user` table stub.
- Full TypeScript typecheck, API tests, D1 integration and browser tests remain pending because the previously reported dependency installation issue is still on hold.
