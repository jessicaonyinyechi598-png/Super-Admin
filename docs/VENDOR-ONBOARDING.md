# Repeatable vendor onboarding procedure

Use this every time you close a hair vendor. Every checklist step in **Super Admin → Vendor onboarding**
is computed from stored evidence, so if it is green, it really happened.

## One-time platform setup (first vendor only)
1. Apply migrations to the target D1 database (`npm run db:migrate:remote -w @platform/api`) — **only after you approve**; this release adds `0017_invitation_delivery.sql` (additive).
2. Set secrets/vars: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (or `APP_URL`) = the public https origin of the app, `PAYMENT_ENCRYPTION_KEY`.
3. Optional email: `BREVO_API_KEY` + `EMAIL_FROM`. Without them the system still works — it shows the activation link so you can send it on WhatsApp.
4. Create the first Super Admin (`npm run setup`), enrol 2FA, then remove `SETUP_TOKEN`.

## Per vendor (about 10 minutes of your time)
1. **Create the vendor** — Vendors → Add vendor. Fill business name, owner name, email, category, location and **WhatsApp number with country code**. A draft storefront is created automatically.
2. **Invite** — open the vendor → **Onboarding** tab → *Send invitation*. If email is not configured the page shows the link with *Copy link* and *Share on WhatsApp*. Links expire after 7 days, work once, and re-sending revokes the previous link.
3. **Vendor activates** — they open the link, choose a password, then sign in at `/login`. They land in their own Vendor Portal. (Checklist: *Account activated*, then *Vendor access verified* after their first successful sign-in.)
4. **Products** — the vendor (or you, while on a call) adds products in Vendor Portal → Products: name, price, availability, optional stock and a photo. At least one priced, available product is required.
5. **Set the vendor to Active** — vendor page → status → *Active* (this is your approval).
6. **Go live** — Onboarding tab → *Go live*. The API refuses and lists exactly what is missing (vendor not active, no WhatsApp number, no sellable product).
7. **Test ordering** — open the public link `/s/<slug>`, place a WhatsApp order (and a website order if the vendor uses checkout), then confirm it appears in the vendor's Orders. The checklist's *Ordering tested* step turns green from the recorded order.
8. **Handover** — when the header reads *Ready for handover*, send the vendor their sign-in URL and storefront link. Support them from Super Admin without taking over their account.

## Troubleshooting
| Symptom | Cause / fix |
|---|---|
| “Email not delivered” after inviting | Brevo not configured; copy the link or use *Share on WhatsApp*. |
| Vendor says link is invalid | Expired, revoked, replaced by a newer link, or already used. Issue a new one. |
| `account_already_exists_contact_support` | An account already uses that email; the invitation cannot create a second one. |
| Go live refused | Read the listed blockers; fix and retry. |
| Vendor signed in but sees “workspace is being prepared” | No active owner membership for that account; check the Onboarding tab. |

## Roles
Owner and manager can edit; staff are read-only. Vendors cannot reach any Super Admin route (verified through the role check, see `PROJECT-STATUS.md`).
