# Phase 8 — Paystack payment integration foundation

## Implemented in this source snapshot

- Vendor-owned Paystack configuration (`sk_test_` / `sk_live_`) with owner-only write access.
- Vendor secret keys and optional webhook signing secrets encrypted at rest using AES-256-GCM.
- Public checkout payment initialization using the order total stored on the server, not a browser-supplied amount.
- One-time order payment access token: the raw token is returned only when the order is created; only its SHA-256 hash is stored.
- Server-side Paystack transaction verification checks the reference, successful status, amount and currency before marking an order paid.
- Webhook endpoint validates the current `Paystack-Signature` format (timestamp + raw-body HMAC-SHA512) when a `whsec_` signing secret is configured; legacy `x-paystack-signature` is supported as a compatibility fallback.
- Duplicate verification is idempotent; successful payment records cannot be downgraded by a later failure event.
- Storefront checkout can redirect to Paystack and verifies the reference after callback.
- WhatsApp orders remain unchanged and can continue to be marked offline by the vendor.

## Required environment setup

Generate a 32-byte encryption key:

```bash
openssl rand -base64 32
```

For local development, put it in `apps/api/.dev.vars` as `PAYMENT_ENCRYPTION_KEY=...`.
For Cloudflare, set it as a Worker secret:

```bash
npx wrangler secret put PAYMENT_ENCRYPTION_KEY
```

Do not commit this key. Keep it stable: losing or rotating it without re-encrypting stored vendor keys will make existing payment credentials unreadable.

Each vendor owner configures their own Paystack secret key in Vendor Portal → Business Settings → Online Payments. Start with a Paystack test key. The optional webhook signing secret is configured in Paystack Dashboard → Developers → API configuration.

Configure the webhook URL to:

`https://YOUR_PLATFORM_HOST/api/storefront/payment/paystack/webhook`

The platform's public API does not accept or expose secret keys from customer checkout requests. Do not put secret keys in frontend code.

## Important scope and limitations

- This implementation uses each vendor's own Paystack integration credentials. It does not yet implement Paystack subaccounts/split settlements or a platform commission model.
- Vendor must collect customer email for website online payment.
- The payment transaction is initialized from the backend. The customer is redirected to Paystack-hosted checkout.
- The payment callback is not trusted by itself; the server calls Paystack's verify endpoint and checks amount/currency/reference.
- Paystack live credentials, webhook delivery and real-money settlement have not been tested in this environment.
- No credentials are included in this ZIP. Vendors must connect their own accounts after the platform is deployed securely.

## Verification status

- SQLite migration smoke test: passed for migrations 0001–0011 with the Better Auth `user` table present.
- API typecheck: blocked by missing `@cloudflare/vitest-pool-workers` and `@cloudflare/workers-types` in the supplied dependency installation.
- Admin build: blocked by missing `vite/client` type definitions.
- Paystack sandbox transaction: not run; requires test credentials and a reachable callback/webhook URL.
- Production migration/deployment: not performed.
