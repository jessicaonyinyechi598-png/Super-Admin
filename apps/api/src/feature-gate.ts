import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { FeatureKey } from '@platform/shared';
import type { HonoEnv } from './env';
import { loadEntitlements, roleMeets, type Entitlements } from './entitlements';

/** Loads the vendor's entitlements once per request and caches them on the request context. */
export async function entitlementsFor(c: Context<HonoEnv>, vendorId: string): Promise<Entitlements> {
  const cached = c.get('entitlements');
  if (cached && cached.vendorId === vendorId) return cached;
  const fresh = await loadEntitlements(c.env.DB!, vendorId);
  c.set('entitlements', fresh);
  return fresh;
}

/**
 * Server-side feature gate. Use AFTER requireVendor(): the tenant comes from the verified membership,
 * never from the request. A disabled feature returns 403 even when the API is called directly.
 */
export const requireFeature = (key: FeatureKey) =>
  createMiddleware<HonoEnv>(async (c, next) => {
    const vendor = c.get('vendor');
    if (!vendor) return c.json({ error: 'vendor_context_missing' }, 500);
    const ent = await entitlementsFor(c, vendor.vendorId);
    const feature = ent.features[key];
    if (!feature || !feature.enabled) {
      return c.json({ error: 'feature_not_enabled', feature: key, reason: feature?.reason ?? 'unknown_feature' }, 403);
    }
    if (!roleMeets(vendor.memberRole, feature.min_member_role)) {
      return c.json({ error: 'insufficient_membership_role', feature: key, required_role: feature.min_member_role }, 403);
    }
    await next();
  });

/** For public (customer-facing) routes that have no vendor session: resolve by the storefront's vendor. */
export async function featureEnabledForVendor(db: D1Database, vendorId: string, ...keys: FeatureKey[]): Promise<boolean> {
  const ent = await loadEntitlements(db, vendorId);
  return keys.every(k => ent.features[k]?.enabled === true);
}

/**
 * A storefront is served when its standard storefront is entitled, or when it is in bespoke mode and the
 * custom-website integration is entitled. Bespoke mode without that entitlement falls back to standard.
 */
export async function storefrontServable(db: D1Database, vendorId: string): Promise<boolean> {
  const [ent, mode] = await Promise.all([
    loadEntitlements(db, vendorId),
    db.prepare(`SELECT mode FROM storefront_integrations WHERE vendor_id=?1`).bind(vendorId).first<{ mode: string }>(),
  ]);
  const f = ent.features;
  return f['storefront.standard']?.enabled === true || (mode?.mode === 'bespoke' && f['storefront.bespoke']?.enabled === true);
}
