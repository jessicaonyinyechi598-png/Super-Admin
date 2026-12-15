D1 migrations are applied in numeric order with `wrangler d1 migrations apply`.

- `0001_login_events.sql` — failed-login monitoring.
- `0002_vendor_management.sql` — vendor records, profiles, lifecycle history, memberships,
  internal notes, and vendor activity.
- `0003_admin_management.sql` — audited administrator role changes.

The current schema and architecture decisions are documented in `docs/DATABASE.md` and
`docs/ARCHITECTURE.md`. Apply migrations to the target D1 database before deploying code
that depends on the new tables.
- `0009_inventory.sql` — optional tracked stock quantities and database-enforced stock deduction/restoration on order confirmation/cancellation.
- `0010_customer_fulfilment.sql` — customer notes and order fulfilment tracking.
- `0011_payments.sql` — one-time order payment token hashes, encrypted vendor Paystack settings metadata, and payment transaction records.
- `0017_invitation_delivery.sql` — records how each vendor invitation was delivered (email vs manual link); additive only.
