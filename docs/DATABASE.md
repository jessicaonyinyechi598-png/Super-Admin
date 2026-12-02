# Database and storage foundation

## Current state

- D1 binding `DB` and R2 binding `MEDIA` are declared in `apps/api/wrangler.jsonc`.
- `GET /api/health` reports `configured` and `ok` for each.
- **No migrations exist yet.** The brief requires an approved schema first; the proposal is below.

## R2 layout (proposal)

```
vendors/{vendorId}/media/{mediaId}      uploaded files
platform/branding/{fileName}            platform logo
```

Files are uploaded through the API, which checks the caller and the vendor before writing.
The `media` table records owner, key, type, size and uploader.

## Schema proposal (for review, not yet created)

Core principles: IDs are text (UUID), timestamps are ISO text, money in integer minor units,
every vendor-owned row has `vendor_id`, nothing sensitive in activity metadata.

| Table | Key columns | Notes |
|---|---|---|
| `admins` | id, email, name, role, status | Login credentials are managed by Better Auth tables |
| `roles`, `permissions`, `role_permissions` | role → permission keys | Super Admin / Admin / Support seeded |
| `vendors` | id, owner_name, email, phone, whatsapp, account_status, source (`self`/`manual`), created_at | |
| `vendor_profiles` | vendor_id, business_name, category, instagram, location, extra_fields (JSON) | Vendor-provided data kept apart from internal data |
| `registrations` | vendor_id, submitted_at, email_verified_at | |
| `approval_history` | vendor_id, admin_id, decision, reason, created_at | |
| `categories` | id, vendor_id, name | |
| `products` | id, vendor_id, category_id, name, description, price_minor, available, archived_at | Archive first, permanent delete separate |
| `media` | id, vendor_id, product_id?, r2_key, mime, size | |
| `storefronts` | id, vendor_id, status, theme, config (JSON) | Status independent of account status |
| `domains` | id, storefront_id, hostname, verified | |
| `orders` | id, vendor_id, reference, status, summary (JSON) | Later; needs a product decision |
| `notifications` | id, admin_id, type, read_at | |
| `activity_logs` | id, actor, action, vendor_id?, target_type, target_id, metadata (JSON), created_at | |
| `internal_notes` | id, vendor_id, admin_id, body | Admin-only |
| `platform_settings` | key, value | |

Security notes: queries on vendor tables must always filter by `vendor_id`; `support` role gets
read permissions only; privileged actions write to `activity_logs`; D1 backups via Time Travel
plus periodic exports.

Open question: orders. Recording an order before opening WhatsApp is a separate product decision.
