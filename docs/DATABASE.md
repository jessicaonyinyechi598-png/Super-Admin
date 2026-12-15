# Database and storage foundation

## Current repository state

The repository contains migrations `0001_login_events.sql` through `0004_business_library.sql`. Their presence does not prove they have been applied to a particular local, preview, or production D1 database. Check each target database's migration history before applying anything. Production migrations require explicit approval.

The API declares D1 binding `DB` and R2 binding `MEDIA` in `apps/api/wrangler.jsonc`. The `/api/health` endpoint checks whether these bindings are available and responsive.

## Current schema introduced by migrations

- `0001_login_events.sql`: failed/successful login event tracking used by platform-admin lockout/security monitoring.
- `0002_vendor_management.sql`: vendor records, profiles, memberships, status history, internal notes and vendor activity records.
- `0003_admin_management.sql`: admin role-change history; Better Auth remains the owner of the user/auth tables.
- `0004_business_library.sql`: `product_categories`, `products`, `media_assets`, and `product_media`.

For Phase 5, products and media are vendor-scoped. Composite foreign keys constrain product/category/media associations to the same vendor. Prices are stored as integer minor units with a currency code. Categories/products/media are archived where supported rather than destructively removed.

## R2 object layout

```text
vendors/{vendorId}/media/{mediaId}
platform/branding/{fileName}
```

Vendor media is stored in the private R2 bucket. Upload and retrieval go through the API, which checks the platform-admin permission and vendor scope in the current implementation. Vendor self-service authorisation is not implemented yet.

## Future schema concepts — not all created

Introduce these incrementally as their phases require; do not pre-create every future table without an implementation need.

| Concept | Purpose / key rules |
|---|---|
| `vendor_applications` | Registration state, verified email and approval lifecycle |
| `vendor_invitations` | Unique, expiring, single-use invitation token hashes and status |
| `vendor_memberships` | User-to-vendor membership and vendor role; distinct from platform roles |
| `storefronts` | One standard storefront per vendor initially; status/config independent of vendor account status |
| `storefront_domains` | Hostname, domain type, verification, SSL and primary-domain state |
| `customers` | Customer identity/contact details scoped to a vendor where appropriate |
| `orders`, `order_items` | Shared order engine; item rows snapshot purchased product details and price |
| `payments` | Payment lifecycle separate from order lifecycle and subscription billing |
| `plans`, `plan_features` | Central definitions of plan entitlements and limits |
| `vendor_subscriptions`, `subscription_events` | Vendor plan lifecycle and audit trail |
| `usage_records` | Measured usage for enforceable limits/billing |

## Data and security invariants

- Every vendor-owned row carries `vendor_id` and is scoped from the authenticated vendor membership on the server. Never rely on a vendor ID supplied by the browser as proof of access.
- Use composite foreign keys to prevent cross-vendor relationships where the schema supports them.
- Vendor roles (`vendor_owner`, `vendor_manager`, `vendor_staff`) are separate from platform roles (`super_admin`, `admin`, `support`).
- Keep `ordering_channel`, `order_status`, and `payment_status` separate.
- Snapshot product name, price and relevant item details on order items.
- Subscription billing is separate from customer order payments.
- Keep internal admin notes private from vendor accounts.
- Record privileged actions in an auditable activity/history table.
- Archive first where recovery is required; permanent deletion is a separate, guarded operation.


## Storefronts (migration 0006)

`storefronts` provisions one standard storefront per vendor, with a unique platform slug, draft/active/suspended status, template key and JSON theme configuration. Existing vendors are backfilled with collision-resistant slugs. New admin-created and application-approved vendors receive a draft storefront in the same database batch as vendor creation. Public reads expose only active storefronts belonging to active, non-archived vendors. Storefront activation remains platform-controlled.


## Phase 8 — Commerce orders (migration 0007)

- `customers`: vendor-scoped customer contact records.
- `orders`: vendor-scoped order header with distinct `ordering_channel`, `order_status`, and `payment_status`; customer/contact and monetary totals are snapshotted.
- `order_items`: product name, SKU, unit price, quantity and line total are snapshotted so later catalogue edits do not rewrite historical orders.
- Both WhatsApp and website orders use the same tables and order lifecycle.


### Phase 8 customer and fulfilment additions (migration 0010)
- `customers.internal_notes` stores private vendor-team notes.
- `orders.fulfillment_status`, `delivery_method`, `delivery_fee_minor`, `shipping_provider`, `tracking_reference`, `fulfillment_note`, `dispatched_at`, and `delivered_at` support fulfilment tracking independently of order/payment status.
- `fulfillment_events` records fulfilment status history.

## Payment records (migration 0011)

- `vendor_payment_settings`: one Paystack integration per vendor; secret key and optional webhook signing secret are AES-GCM ciphertext, never plaintext. `mode` distinguishes test/live credentials.
- `payment_transactions`: provider reference, amount/currency snapshot, authorization URL, provider transaction ID, status and verification timestamps; references are globally unique.
- `orders.payment_token_hash`: SHA-256 hash of a high-entropy one-time token used to authorize payment initialization for a public checkout order. The raw token is returned only in the order-creation response.

Online payment status is updated only after server-side Paystack verification confirms successful status, exact reference, amount and currency. WhatsApp orders remain separate and can use offline payment recording.

## Plans and subscriptions (migration 0014)

`plans` defines platform tiers; `plan_features` stores JSON feature values. `vendor_subscriptions` links each vendor to its current plan and lifecycle state. `subscription_events` records changes and `usage_records` stores period-based usage. Migration seeds Basic/Growth/Premium as configurable starting definitions; paid prices are deliberately NULL. Existing and future vendors receive Basic until an administrator assigns another plan.
