// Shared types and constants used by the API and every front end
// (Super Admin now, Vendor Portal and public site later).
// Keep this package free of runtime dependencies.

export const ACCOUNT_STATUSES = [
  'pending',
  'awaiting_information',
  'active',
  'suspended',
  'rejected',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  pending: 'Pending',
  awaiting_information: 'Awaiting information',
  active: 'Active',
  suspended: 'Suspended',
  rejected: 'Rejected',
};

// Storefront status is independent of account status (brief, section 11.6).
export const STOREFRONT_STATUSES = [
  'not_created',
  'draft',
  'in_development',
  'published',
  'suspended',
] as const;
export type StorefrontStatus = (typeof STOREFRONT_STATUSES)[number];

export const STOREFRONT_STATUS_LABELS: Record<StorefrontStatus, string> = {
  not_created: 'Not created',
  draft: 'Draft',
  in_development: 'In development',
  published: 'Published',
  suspended: 'Suspended',
};

export const ADMIN_ROLES = ['super_admin', 'admin', 'support'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support',
};

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && (ADMIN_ROLES as readonly string[]).includes(value);
}

// ---- Permissions (recommendation: a fixed map in code for now; becomes editable
// in the database in Phase 8 "Roles and permissions"). ----
export const PERMISSIONS = [
  'vendors.view',
  'vendors.manage',
  'vendors.approve',
  'products.view',
  'products.manage',
  'storefronts.view',
  'storefronts.manage',
  'orders.view',
  'activity.view',
  'notifications.view',
  'settings.view',
  'settings.manage',
  'admins.manage',
  'exports.sensitive',
] as const;
export type Permission =
  | 'vendors.view'
  | 'vendors.create'
  | 'vendors.edit'
  | 'vendors.status'
  | 'vendors.archive'
  | 'vendors.restore'
  | 'vendor_notes.view'
  | 'vendor_notes.create'
  | 'vendor_notes.edit'
  | 'vendor_notes.delete'
  | 'products.view'
  | 'storefronts.view'
  | 'orders.view'
  | 'activity.view'
  | 'notifications.view'
  | 'settings.view';

export const VENDOR_STATUSES = [
  'pending',
  'awaiting_information',
  'active',
  'suspended',
  'rejected',
] as const;

export type VendorStatus = (typeof VENDOR_STATUSES)[number];

export const ROLE_PERMISSIONS: Record<AdminRole, readonly Permission[]> = {
  super_admin: [
    'vendors.view',
    'vendors.create',
    'vendors.edit',
    'vendors.status',
    'vendors.archive',
    'vendors.restore',
    'vendor_notes.view',
    'vendor_notes.create',
    'vendor_notes.edit',
    'vendor_notes.delete',
    'products.view',
    'storefronts.view',
    'orders.view',
    'activity.view',
    'notifications.view',
    'settings.view',
  ],
  admin: [
    'vendors.view',
    'vendors.create',
    'vendors.edit',
    'vendors.status',
    'vendors.archive',
    'vendors.restore',
    'vendor_notes.view',
    'vendor_notes.create',
    'vendor_notes.edit',
    'vendor_notes.delete',
    'products.view',
    'storefronts.view',
    'orders.view',
    'activity.view',
    'notifications.view',
    'settings.view',
  ],
  support: [
    'vendors.view',
    'vendor_notes.view',
    'products.view',
    'storefronts.view',
    'orders.view',
    'activity.view',
    'notifications.view',
  ],
};

export function can(role: AdminRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
}

export interface MeResponse {
  user: AdminUser;
  permissions: Permission[];
}

/** Sign-in protection (enforced by the API, shown to the user in messages). */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const MIN_PASSWORD_LENGTH = 12;

export interface ServiceCheck {
  /** Is the binding present in this environment? */
  configured: boolean;
  /** Did a trivial request to it succeed? */
  ok: boolean;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  time: string;
  checks: {
    database: ServiceCheck;
    storage: ServiceCheck;
  };
}
