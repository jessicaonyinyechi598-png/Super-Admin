import type {
  AccountStatus,
  AdminRole,
  HealthResponse,
  AdminDirectoryItem,
  AdminRoleHistoryItem,
  VendorStatus,
} from '@platform/shared';

export interface ApiErrorPayload {
  error?: string;
  message?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  /** Full error body from the API (e.g. the `blockers` list on storefront_not_ready). */
  readonly details: Record<string, unknown> | null;

  constructor(status: number, code: string, message?: string, details: Record<string, unknown> | null = null) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface VendorListItem {
  id: string;
  owner_name: string;
  email: string;
  phone: string | null;
  whatsapp: string | null;
  status: VendorStatus;
  source: string;
  archived_at: string | null;
  archived_by: string | null;
  archive_reason: string | null;
  created_at: string;
  updated_at: string;
  business_name: string | null;
  category: string | null;
  instagram: string | null;
  location: string | null;
}

export interface VendorDetail extends VendorListItem {
  extra_fields_json?: string;
}

export interface VendorMembershipItem {
  id: string;
  vendor_id: string;
  user_id: string;
  member_role: 'owner' | 'manager' | 'staff';
  status: 'invited' | 'active' | 'suspended' | 'revoked';
  invited_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface VendorStatusHistoryItem {
  id: string;
  vendor_id: string;
  from_status: AccountStatus | null;
  to_status: AccountStatus;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface VendorInternalNote {
  id: string;
  vendor_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  deleted_by?: string | null;
}

export interface VendorActivityItem {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  vendor_id: string | null;
  target_type: string;
  target_id: string | null;
  metadata_json: string;
  created_at: string;
}

export interface ListVendorsParams {
  q?: string;
  status?: string;
  category?: string;
  includeArchived?: boolean;
}

export interface CreateVendorInput {
  owner_name: string;
  email: string;
  business_name: string;
  phone?: string | null;
  whatsapp?: string | null;
  category?: string | null;
  instagram?: string | null;
  location?: string | null;
  status?: VendorStatus;
}

export interface UpdateVendorInput {
  owner_name?: string;
  email?: string;
  phone?: string | null;
  whatsapp?: string | null;
  business_name?: string | null;
  category?: string | null;
  instagram?: string | null;
  location?: string | null;
}

async function requestJson<T>(
  input: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(input, {
    credentials: 'include',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      payload = null;
    }
    const code = payload?.error || `http_${response.status}`;
    throw new ApiError(response.status, code, payload?.message, payload as Record<string, unknown> | null);
  }

  return (await response.json()) as T;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/health', { signal });
}

export async function listVendors(
  params: ListVendorsParams = {},
  signal?: AbortSignal
): Promise<VendorListItem[]> {
  const search = new URLSearchParams();
  if (params.q?.trim()) search.set('q', params.q.trim());
  if (params.status?.trim()) search.set('status', params.status.trim());
  if (params.category?.trim()) search.set('category', params.category.trim());
  if (params.includeArchived) search.set('includeArchived', 'true');

  const qs = search.toString();
  const url = qs ? `/api/vendors?${qs}` : '/api/vendors';
  const data = await requestJson<{ vendors?: VendorListItem[] }>(url, { signal });
  return data.vendors ?? [];
}

export async function getVendor(
  id: string,
  signal?: AbortSignal
): Promise<{
  vendor: VendorDetail;
  memberships: VendorMembershipItem[];
  status_history: VendorStatusHistoryItem[];
}> {
  return requestJson(`/api/vendors/${encodeURIComponent(id)}`, { signal });
}

export async function createVendor(
  input: CreateVendorInput
): Promise<VendorDetail> {
  const data = await requestJson<{ vendor: VendorDetail }>('/api/vendors', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.vendor;
}

export async function updateVendor(
  id: string,
  input: UpdateVendorInput
): Promise<VendorDetail> {
  const data = await requestJson<{ vendor: VendorDetail }>(
    `/api/vendors/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    }
  );
  return data.vendor;
}

export async function changeVendorStatus(
  id: string,
  status: VendorStatus,
  reason?: string
): Promise<{
  vendor_id: string;
  from_status: VendorStatus;
  status: VendorStatus;
  reason: string | null;
}> {
  return requestJson(`/api/vendors/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body: JSON.stringify({ status, reason }),
  });
}

export async function archiveVendor(
  id: string,
  reason?: string
): Promise<{
  vendor_id: string;
  archived_at: string;
  archive_reason: string | null;
}> {
  return requestJson(`/api/vendors/${encodeURIComponent(id)}/archive`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function restoreVendor(id: string): Promise<{
  vendor_id: string;
  archived_at: null;
  status: VendorStatus;
}> {
  return requestJson(`/api/vendors/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
  });
}

export async function listVendorNotes(
  vendorId: string,
  signal?: AbortSignal
): Promise<VendorInternalNote[]> {
  const data = await requestJson<{ notes?: VendorInternalNote[] }>(
    `/api/vendors/${encodeURIComponent(vendorId)}/notes`,
    { signal }
  );
  return data.notes ?? [];
}

export async function createVendorNote(
  vendorId: string,
  body: string
): Promise<VendorInternalNote> {
  const data = await requestJson<{ note: VendorInternalNote }>(
    `/api/vendors/${encodeURIComponent(vendorId)}/notes`,
    {
      method: 'POST',
      body: JSON.stringify({ body }),
    }
  );
  return data.note;
}

export async function updateVendorNote(
  vendorId: string,
  noteId: string,
  body: string
): Promise<VendorInternalNote> {
  const data = await requestJson<{ note: VendorInternalNote }>(
    `/api/vendors/${encodeURIComponent(vendorId)}/notes/${encodeURIComponent(noteId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ body }),
    }
  );
  return data.note;
}

export async function deleteVendorNote(
  vendorId: string,
  noteId: string
): Promise<void> {
  await requestJson<{ ok?: boolean }>(
    `/api/vendors/${encodeURIComponent(vendorId)}/notes/${encodeURIComponent(noteId)}`,
    {
      method: 'DELETE',
    }
  );
}

export async function listVendorActivity(
  vendorId: string,
  signal?: AbortSignal
): Promise<VendorActivityItem[]> {
  const data = await requestJson<{ activity?: VendorActivityItem[] }>(
    `/api/vendors/${encodeURIComponent(vendorId)}/activity`,
    { signal }
  );
  return data.activity ?? [];
}

export async function listAdmins(signal?: AbortSignal): Promise<AdminDirectoryItem[]> {
  const data = await requestJson<{ admins?: AdminDirectoryItem[] }>('/api/admins', { signal });
  return data.admins ?? [];
}

export async function listAdminRoles(signal?: AbortSignal): Promise<Array<{ role: AdminRole; permissions: string[] }>> {
  const data = await requestJson<{ roles?: Array<{ role: AdminRole; permissions: string[] }> }>('/api/admins/roles', { signal });
  return data.roles ?? [];
}

export async function updateAdminRole(
  id: string,
  role: AdminRole,
  reason?: string,
): Promise<{ admin_id: string; previous_role: AdminRole; role: AdminRole; changed_at: string }> {
  return requestJson(`/api/admins/${encodeURIComponent(id)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role, reason }),
  });
}

export async function listAdminRoleHistory(id: string, signal?: AbortSignal): Promise<AdminRoleHistoryItem[]> {
  const data = await requestJson<{ history?: AdminRoleHistoryItem[] }>(
    `/api/admins/${encodeURIComponent(id)}/role-history`,
    { signal },
  );
  return data.history ?? [];
}

export interface ProductCategory { id: string; vendor_id: string; name: string; description: string | null; sort_order: number; archived_at: string | null; created_at: string; updated_at: string }
export interface ProductItem { id: string; vendor_id: string; category_id: string | null; category_name?: string | null; name: string; description: string | null; sku: string | null; price_minor: number | null; currency: string; availability: 'available' | 'sold_out' | 'preorder' | 'unavailable'; archived_at: string | null; media_count?: number; created_at: string; updated_at: string }
export interface CreateProductInput { vendor_id: string; name: string; category_id?: string | null; description?: string | null; sku?: string | null; price_minor?: number | null; currency?: string; availability?: ProductItem['availability'] }
export async function listProducts(vendorId: string, q = '', includeArchived = false, signal?: AbortSignal): Promise<ProductItem[]> {
  const params = new URLSearchParams({ vendorId }); if (q) params.set('q', q); if (includeArchived) params.set('includeArchived', 'true');
  const data = await requestJson<{ products?: ProductItem[] }>(`/api/products?${params}`, { signal }); return data.products ?? [];
}
export async function listProductCategories(vendorId: string, signal?: AbortSignal): Promise<ProductCategory[]> {
  const data = await requestJson<{ categories?: ProductCategory[] }>(`/api/products/categories?vendorId=${encodeURIComponent(vendorId)}`, { signal }); return data.categories ?? [];
}
export async function createProduct(input: CreateProductInput): Promise<ProductItem> {
  const data = await requestJson<{ product: ProductItem }>('/api/products', { method: 'POST', body: JSON.stringify(input) }); return data.product;
}
export async function createProductCategory(input: { vendor_id: string; name: string; description?: string }): Promise<ProductCategory> {
  const data = await requestJson<{ category: ProductCategory }>('/api/products/categories', { method: 'POST', body: JSON.stringify(input) }); return data.category;
}
export async function archiveProduct(id: string, vendorId: string): Promise<void> {
  await requestJson(`/api/products/${encodeURIComponent(id)}/archive`, { method: 'POST', body: JSON.stringify({ vendor_id: vendorId }) });
}


export async function updateProduct(id: string, input: CreateProductInput): Promise<ProductItem> {
  const data = await requestJson<{ product: ProductItem }>(`/api/products/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
  return data.product;
}

export interface MediaAsset { id: string; vendor_id: string; media_type: 'image' | 'video'; mime_type: string; size_bytes: number; original_filename: string | null; alt_text: string | null; created_at: string }
export async function uploadProductMedia(vendorId: string, file: File, altText?: string): Promise<MediaAsset> {
  const form = new FormData();
  form.set('vendor_id', vendorId);
  form.set('file', file);
  if (altText) form.set('alt_text', altText);
  const response = await fetch('/api/products/media/upload', { method: 'POST', credentials: 'include', headers: { Accept: 'application/json' }, body: form });
  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try { payload = await response.json() as ApiErrorPayload; } catch { payload = null; }
    throw new ApiError(response.status, payload?.error || `http_${response.status}`, payload?.message);
  }
  const data = await response.json() as { media: MediaAsset };
  return data.media;
}
export async function attachProductMedia(productId: string, vendorId: string, mediaId: string): Promise<void> {
  await requestJson(`/api/products/${encodeURIComponent(productId)}/media`, { method: 'POST', body: JSON.stringify({ vendor_id: vendorId, media_id: mediaId, is_primary: false }) });
}

export async function listProductMedia(productId: string, vendorId: string, signal?: AbortSignal): Promise<MediaAsset[]> {
  const params = new URLSearchParams({ vendorId });
  const data = await requestJson<{ media?: MediaAsset[] }>(`/api/products/${encodeURIComponent(productId)}/media?${params}`, { signal });
  return data.media ?? [];
}


// ---- Vendor onboarding (Super Admin) ----
export interface OnboardingStep { key: string; label: string; complete: boolean; evidence: string }
export interface OnboardingSummary {
  vendor_id: string; business_name: string | null; owner_name: string; email: string; vendor_status: string;
  storefront_status: string | null; storefront_slug: string | null;
  steps_complete: number; steps_total: number; ready_for_handover: boolean;
  next_step: { key: string; label: string; evidence: string } | null;
}
export interface OnboardingDetail extends OnboardingSummary { steps: OnboardingStep[] }
export interface VendorInvitationItem {
  id: string; email: string; vendor_id: string; expires_at: string; accepted_at: string | null; revoked_at: string | null;
  created_at: string; sent_at: string | null; delivery_method: 'email' | 'manual_link' | null; send_error: string | null;
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
}
export interface CreatedInvitation {
  invitation: { id: string; email: string; vendor_id: string; expires_at: string; email_delivered: boolean };
  accept_url: string;
}
export async function listOnboarding(signal?: AbortSignal): Promise<OnboardingSummary[]> {
  return (await requestJson<{ vendors: OnboardingSummary[] }>('/api/vendors/onboarding', { signal })).vendors;
}
export async function getOnboarding(id: string, signal?: AbortSignal): Promise<OnboardingDetail> {
  return (await requestJson<{ onboarding: OnboardingDetail }>(`/api/vendors/${encodeURIComponent(id)}/onboarding`, { signal })).onboarding;
}
export async function listVendorInvitations(vendorId: string, signal?: AbortSignal): Promise<VendorInvitationItem[]> {
  return (await requestJson<{ invitations: VendorInvitationItem[] }>(`/api/vendor-onboarding/invitations?vendor_id=${encodeURIComponent(vendorId)}`, { signal })).invitations;
}
export async function createVendorInvitation(vendorId: string, email: string): Promise<CreatedInvitation> {
  return requestJson<CreatedInvitation>('/api/vendor-onboarding/invitations', { method: 'POST', body: JSON.stringify({ vendor_id: vendorId, email }) });
}
export async function revokeVendorInvitation(id: string): Promise<void> {
  await requestJson<{ revoked: boolean }>(`/api/vendor-onboarding/invitations/${encodeURIComponent(id)}/revoke`, { method: 'POST' });
}
export async function setStorefrontStatus(vendorId: string, status: 'active' | 'draft' | 'suspended'): Promise<{ storefront: { slug: string; status: string; public_path: string } }> {
  return requestJson(`/api/vendors/${encodeURIComponent(vendorId)}/storefront-status`, { method: 'POST', body: JSON.stringify({ status }) });
}

// ---- Feature entitlements (Phase 16) ----
export type { EffectiveFeature } from '@platform/shared';
export async function getVendorFeatures(vendorId: string, signal?: AbortSignal): Promise<{ plan: string | null; features: import('@platform/shared').EffectiveFeature[] }> {
  return requestJson(`/api/features/vendors/${encodeURIComponent(vendorId)}`, { signal });
}
export async function setVendorFeature(vendorId: string, key: string, value: boolean | number, reason?: string): Promise<void> {
  await requestJson(`/api/features/vendors/${encodeURIComponent(vendorId)}/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ value, reason }) });
}
export async function clearVendorFeature(vendorId: string, key: string): Promise<void> {
  await requestJson(`/api/features/vendors/${encodeURIComponent(vendorId)}/${encodeURIComponent(key)}`, { method: 'DELETE' });
}
