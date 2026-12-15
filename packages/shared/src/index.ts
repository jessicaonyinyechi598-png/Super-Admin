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
// in the database in the later database-backed permissions phase). ----
export const PERMISSIONS = [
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
  'products.create',
  'products.edit',
  'products.archive',
  'media.view',
  'media.manage',
  'storefronts.view',
  'orders.view',
  'activity.view',
  'notifications.view',
  'settings.view',
  'settings.manage',
  'admins.view',
  'admins.manage',
  'roles.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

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
    'vendors.view', 'vendors.create', 'vendors.edit', 'vendors.status', 'vendors.archive', 'vendors.restore',
    'vendor_notes.view', 'vendor_notes.create', 'vendor_notes.edit', 'vendor_notes.delete',
    'products.view', 'products.create', 'products.edit', 'products.archive', 'media.view', 'media.manage',
    'storefronts.view', 'orders.view', 'activity.view', 'notifications.view', 'settings.view', 'settings.manage', 'admins.view', 'admins.manage', 'roles.view',
  ],
  admin: [
    'vendors.view', 'vendors.create', 'vendors.edit', 'vendors.status', 'vendors.archive', 'vendors.restore',
    'vendor_notes.view', 'vendor_notes.create', 'vendor_notes.edit', 'vendor_notes.delete',
    'products.view', 'products.create', 'products.edit', 'products.archive', 'media.view', 'media.manage',
    'storefronts.view', 'orders.view', 'activity.view', 'notifications.view', 'settings.view', 'settings.manage', 'admins.view', 'roles.view',
  ],
  support: [
    'vendors.view', 'vendor_notes.view', 'products.view', 'media.view',
    'storefronts.view', 'orders.view', 'activity.view', 'notifications.view',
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

export interface AdminDirectoryItem {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  email_verified: boolean;
  two_factor_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminRoleHistoryItem {
  id: string;
  admin_user_id: string;
  previous_role: AdminRole;
  new_role: AdminRole;
  changed_by: string | null;
  reason: string | null;
  created_at: string;
}


// ---- Feature registry (Phase 16). The database `feature_registry` table is the source of truth;
// these keys exist so code can refer to features with type safety. apps/api/scripts/verify-entitlements.mjs
// fails if this list and the migrated registry ever drift apart. ----
export const FEATURE_KEYS = [
  'dashboard', 'business_profile', 'products', 'products.limit', 'media.storage_mb',
  'orders', 'orders.whatsapp', 'orders.web_checkout', 'customers',
  'storefront.standard', 'storefront.bespoke', 'domains.custom',
  'analytics.basic', 'analytics.advanced', 'reviews', 'business_library', 'staff.accounts',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export type FeatureSource = 'core' | 'override' | 'plan' | 'default';
export type FeatureOffReason = 'not_entitled' | 'not_released' | 'dependency_disabled' | 'invalid_value';

export interface EffectiveFeature {
  key: string;
  name: string;
  description: string;
  category: string;
  kind: 'boolean' | 'limit';
  status: 'available' | 'beta' | 'planned' | 'deprecated';
  is_core: boolean;
  enforced: boolean;
  min_member_role: 'staff' | 'manager' | 'owner';
  module_version: string;
  requires: string[];
  /** What the vendor is actually allowed to use right now. */
  enabled: boolean;
  /** Numeric limit for kind=limit (-1 = unlimited); null for booleans. */
  limit: number | null;
  source: FeatureSource;
  reason: FeatureOffReason | null;
  /** For reason=dependency_disabled: the first missing dependency. */
  blocked_by: string | null;
  /** Value the plan alone would give (null when the plan does not set it). */
  plan_value: boolean | number | null;
  default_value: boolean | number;
  override: { value: boolean | number; reason: string | null; updated_at: string } | null;
}
