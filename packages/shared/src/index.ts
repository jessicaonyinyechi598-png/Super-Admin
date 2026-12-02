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
