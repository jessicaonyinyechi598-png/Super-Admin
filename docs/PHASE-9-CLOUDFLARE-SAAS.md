# Phase 9 — Cloudflare for SaaS integration

## Implemented in this source snapshot

- Server-side Cloudflare for SaaS API adapter for custom hostname create, retrieve, and delete.
- Admin-only provisioning endpoint: `POST /api/vendors/domains/:id/provision`.
- Admin-only status refresh endpoint: `POST /api/vendors/domains/:id/sync`.
- Activation now requires all of the following: vendor ownership TXT verification, Cloudflare hostname status `active`, Cloudflare certificate status `active`, and authoritative DNS CNAME matching `CLOUDFLARE_CNAME_TARGET`.
- Vendor domain list returns Cloudflare hostname/SSL state, the configured CNAME target, and the provider validation records needed to complete setup.
- Vendor domain removal also removes the Cloudflare custom hostname before marking the local record removed.
- Migration `0013_cloudflare_saas.sql` stores the Cloudflare custom-hostname ID, provider state, last-sync time, and non-secret validation instructions.

## Required Cloudflare setup

Cloudflare for SaaS must be enabled for the platform's zone. Configure a fallback origin and a proxied CNAME target in that zone. The CNAME target should route to the Worker-backed application origin. Use a Cloudflare API token restricted to the relevant zone with `SSL and Certificates Read` and `SSL and Certificates Write` permissions.

Set these Worker secrets/vars:

- `CLOUDFLARE_API_TOKEN` — secret, set with `wrangler secret put CLOUDFLARE_API_TOKEN`.
- `CLOUDFLARE_ZONE_ID` — zone ID.
- `CLOUDFLARE_CNAME_TARGET` — managed CNAME target customers must point their hostname to.

Do not commit the API token to source control or put it in `wrangler.jsonc` vars.

## Operational flow

1. Vendor owner requests a custom hostname and adds the platform TXT ownership challenge.
2. Vendor requests ownership verification through `POST /api/vendor/domains/:id/verify`.
3. Platform admin provisions the hostname through `POST /api/vendors/domains/:id/provision`.
4. Vendor adds the CNAME record and the Cloudflare-provided ownership/certificate validation records.
5. Platform admin refreshes provider state through `POST /api/vendors/domains/:id/sync` until both hostname and SSL are active.
6. Platform admin activates through `POST /api/vendors/domains/:id/activate`. The API additionally checks that public DNS CNAME matches the configured target.

Cloudflare documents hostname activation and certificate issuance as separate states; both must be active, and DNS must point to the SaaS CNAME target, before production HTTPS traffic is considered ready. See [Cloudflare for SaaS common API calls](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/common-api-calls/) and [getting started](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/getting-started/).

## Limitations / deployment prerequisites

- Cloudflare for SaaS enablement, fallback origin, and CNAME target must be configured in the Cloudflare dashboard before API provisioning will work.
- This source does not configure Cloudflare DNS records in a vendor's DNS provider. Vendors must add the records at their DNS host.
- Apex/root domains may require Cloudflare apex proxying; the current activation check expects a visible CNAME record. Subdomains such as `www.example.com` are the supported path for this implementation.
- Cloudflare API calls, live DNS, certificate issuance, D1 deployment, browser testing, and production routing have not been exercised in this environment.
- The existing initial platform TXT challenge is an additional ownership check. Cloudflare may request separate ownership and certificate validation records; vendors must complete those too.
