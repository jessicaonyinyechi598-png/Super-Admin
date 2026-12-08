import type {
  AccountStatus,
  AdminRole,
  HealthResponse,
  VendorStatus,
} from '@platform/shared';

export interface ApiErrorPayload {
  error?: string;
  message?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string) {
    super(message ?? code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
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
    throw new ApiError(response.status, code, payload?.message);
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
