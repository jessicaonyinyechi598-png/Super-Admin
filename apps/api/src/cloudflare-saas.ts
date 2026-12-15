import type { Bindings } from './env';

type CloudflareEnvelope<T> = { success: boolean; errors?: Array<{ message?: string; code?: number }>; result?: T | null };
export type CloudflareCustomHostname = {
  id: string;
  hostname: string;
  status: string;
  ssl?: { status?: string; method?: string; validation_records?: Array<{ txt_name?: string; txt_value?: string; status?: string }> };
  ownership_verification?: { name?: string; type?: string; value?: string };
  ownership_verification_http?: { http_url?: string; http_body?: string };
  verification_errors?: string[];
};

export class CloudflareSaasError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

function config(env: Bindings) {
  if (!env.CLOUDFLARE_API_TOKEN || !env.CLOUDFLARE_ZONE_ID || !env.CLOUDFLARE_CNAME_TARGET) {
    throw new CloudflareSaasError('cloudflare_saas_not_configured', 503);
  }
  return { token: env.CLOUDFLARE_API_TOKEN, zoneId: env.CLOUDFLARE_ZONE_ID, cnameTarget: env.CLOUDFLARE_CNAME_TARGET };
}

async function request<T>(env: Bindings, path: string, init?: RequestInit): Promise<T> {
  const cfg = config(env);
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: { authorization: `Bearer ${cfg.token}`, 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const payload = await response.json().catch(() => null) as CloudflareEnvelope<T> | null;
  if (!response.ok || !payload?.success || !payload.result) {
    const message = payload?.errors?.map((e) => e.message).filter(Boolean).join('; ') || 'cloudflare_api_error';
    throw new CloudflareSaasError(message, response.status >= 400 && response.status < 500 ? 409 : 502);
  }
  return payload.result;
}

export async function createCustomHostname(env: Bindings, input: { hostname: string; domainId: string; vendorId: string }) {
  const cfg = config(env);
  const result = await request<CloudflareCustomHostname>(env, `/zones/${cfg.zoneId}/custom_hostnames`, {
    method: 'POST',
    body: JSON.stringify({
      hostname: input.hostname,
      custom_metadata: { platform_domain_id: input.domainId, platform_vendor_id: input.vendorId },
      ssl: { method: 'txt', type: 'dv', bundle_method: 'ubiquitous', settings: { min_tls_version: '1.2', http2: 'on', tls_1_3: 'on' } },
    }),
  });
  return { ...result, cnameTarget: cfg.cnameTarget };
}

export async function getCustomHostname(env: Bindings, customHostnameId: string) {
  const cfg = config(env);
  return request<CloudflareCustomHostname>(env, `/zones/${cfg.zoneId}/custom_hostnames/${encodeURIComponent(customHostnameId)}`);
}

export async function deleteCustomHostname(env: Bindings, customHostnameId: string) {
  const cfg = config(env);
  const response = await fetch(`https://api.cloudflare.com/client/v4/zones/${cfg.zoneId}/custom_hostnames/${encodeURIComponent(customHostnameId)}`, {
    method: 'DELETE', headers: { authorization: `Bearer ${cfg.token}` },
  });
  const payload = await response.json().catch(() => null) as CloudflareEnvelope<{ id?: string }> | null;
  if (!response.ok || !payload?.success) {
    const message = payload?.errors?.map((e) => e.message).filter(Boolean).join('; ') || 'cloudflare_delete_failed';
    throw new CloudflareSaasError(message, response.status >= 400 && response.status < 500 ? 409 : 502);
  }
}

export function mapCloudflareSslStatus(status: string | undefined): 'pending' | 'active' | 'failed' {
  if (status === 'active') return 'active';
  if (status === 'pending_validation' || status === 'pending_issuance' || status === 'pending_deployment' || status === 'pending') return 'pending';
  if (status === 'deleted' || status === 'expired' || status === 'failed' || status === 'validation_timed_out') return 'failed';
  return 'pending';
}
