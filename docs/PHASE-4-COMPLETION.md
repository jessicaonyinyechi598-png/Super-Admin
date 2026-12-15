# Phase 4 — Admin management and role visibility

## Included in this phase

- Permission-protected administrator directory (`GET /api/admins`).
- Fixed, code-defined role and permission matrix (`GET /api/admins/roles`).
- Super-admin-only role changes (`PATCH /api/admins/:id/role`).
- Immutable role-change history (`GET /api/admins/:id/role-history`).
- Admin directory UI with role changes and expandable role history.
- Roles & permissions UI.
- Navigation and page-level visibility checks for administrator/role screens.
- Tests for authentication, directory access, role matrix access, role changes, role history, invalid/unchanged roles, non-platform role filtering, support restrictions, and last-super-admin protection.

## Security and scope notes

- The administrator directory filters to the three recognised platform roles. Do not treat this as sufficient separation for future vendor accounts: the current Better Auth `user.role` field is being used for platform roles. Before enabling vendor self-registration or vendor login, introduce an explicit account-type distinction or another safe model so a vendor account cannot receive a platform role such as `support` by default.
- Admin invitations/account creation are not part of Phase 4. They remain deferred to a later account-provisioning phase.
- Permissions remain fixed in `packages/shared`; editable database-backed permissions are not part of this phase.
- The migration `0003_admin_management.sql` must be applied to the target D1 database before using role history.

## Verification status

The uploaded project snapshot was updated, but dependency installation timed out in the working environment. Therefore TypeScript, production build, and Vitest results have **not** been independently re-run on this updated snapshot. Run the following from the repository root in Codespaces:

```bash
npm ci
npm run typecheck
npm test -w @platform/api
npm run build
```

Apply local migrations only after confirming the current migration history; do not reset the D1 database.

## Next milestone

Phase 5: Product and Business Library foundation — category and product records first, followed by media storage and product-media association. Keep storefront publishing separate until the product/library workflow is usable.
