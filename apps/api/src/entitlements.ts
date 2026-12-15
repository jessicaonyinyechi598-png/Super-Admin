// Feature entitlement resolution (Phase 16). Pure logic plus D1 loading; no framework imports so the
// same module is exercised by apps/api/scripts/verify-entitlements.mjs against the real migrations.
//
// Order of authority for a vendor feature:  override  >  plan  >  registry default.
// Core features are always on. 'planned' features (module not shipped) are never effective.
// A feature is off while any feature it requires is off. Malformed stored values fail closed.
import type { EffectiveFeature } from '@platform/shared';

export interface RegistryRow {
  key: string; name: string; description: string; category: string;
  kind: 'boolean' | 'limit'; status: EffectiveFeature['status'];
  is_core: number; default_value_json: string; min_member_role: EffectiveFeature['min_member_role'];
  module_version: string; enforced: number; sort_order: number;
}
export interface OverrideRow { feature_key: string; value_json: string; reason: string | null; updated_at: string }
export interface PlanRow { feature_key: string; feature_value_json: string }
export interface DependencyRow { feature_key: string; requires_key: string }

export interface Entitlements {
  vendorId: string;
  planCode: string | null;
  features: Record<string, EffectiveFeature>;
}

const parse = (json: string): unknown => { try { return JSON.parse(json); } catch { return undefined; } };
/** A stored value is valid for its kind or it is rejected. Limits are integers >= -1. */
export function coerceValue(kind: 'boolean' | 'limit', raw: unknown): boolean | number | null {
  if (kind === 'boolean') return typeof raw === 'boolean' ? raw : null;
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= -1 ? raw : null;
}

export function computeEntitlements(input: {
  vendorId: string; planCode: string | null;
  registry: RegistryRow[]; dependencies: DependencyRow[]; plan: PlanRow[]; overrides: OverrideRow[];
}): Entitlements {
  const planMap = new Map(input.plan.map(p => [p.feature_key, p.feature_value_json]));
  const overrideMap = new Map(input.overrides.map(o => [o.feature_key, o]));
  const requires = new Map<string, string[]>();
  for (const d of input.dependencies) requires.set(d.feature_key, [...(requires.get(d.feature_key) ?? []), d.requires_key]);

  const features: Record<string, EffectiveFeature> = {};
  for (const r of [...input.registry].sort((a, b) => a.sort_order - b.sort_order)) {
    const defaultValue = coerceValue(r.kind, parse(r.default_value_json)) ?? (r.kind === 'boolean' ? false : 0);
    const planParsed = planMap.has(r.key) ? coerceValue(r.kind, parse(planMap.get(r.key)!)) : undefined;
    const ov = overrideMap.get(r.key);
    const ovParsed = ov ? coerceValue(r.kind, parse(ov.value_json)) : undefined;

    let value: boolean | number; let source: EffectiveFeature['source']; let reason: EffectiveFeature['reason'] = null;
    if (r.is_core) { value = r.kind === 'boolean' ? true : defaultValue; source = 'core'; }
    else if (ov) {
      source = 'override';
      if (ovParsed === null || ovParsed === undefined) { value = r.kind === 'boolean' ? false : 0; reason = 'invalid_value'; } else value = ovParsed;
    } else if (planMap.has(r.key)) {
      source = 'plan';
      if (planParsed === null || planParsed === undefined) { value = r.kind === 'boolean' ? false : 0; reason = 'invalid_value'; } else value = planParsed;
    } else { value = defaultValue; source = 'default'; }

    // For booleans, "enabled" is the value. For limits, the feature is usable when it is released and its
    // dependencies are met; the numeric value is the cap the route enforces.
    let enabled = r.kind === 'boolean' ? value === true : reason === null;
    if (r.is_core) enabled = true;
    else if (r.status === 'planned') { enabled = false; reason = 'not_released'; }
    else if (!enabled && reason === null) reason = 'not_entitled';

    features[r.key] = {
      key: r.key, name: r.name, description: r.description, category: r.category, kind: r.kind, status: r.status,
      is_core: Boolean(r.is_core), enforced: Boolean(r.enforced), min_member_role: r.min_member_role,
      module_version: r.module_version, requires: requires.get(r.key) ?? [], enabled,
      limit: r.kind === 'limit' ? (value as number) : null, source, reason, blocked_by: null,
      plan_value: planMap.has(r.key) ? (planParsed ?? null) : null, default_value: defaultValue,
      override: ov ? { value: (ovParsed ?? (r.kind === 'boolean' ? false : 0)) as boolean | number, reason: ov.reason, updated_at: ov.updated_at } : null,
    };
  }

  // Dependencies: iterate to a fixed point so chains (analytics.advanced -> analytics.basic -> orders -> products) cascade.
  for (let pass = 0; pass <= input.registry.length; pass++) {
    let changed = false;
    for (const f of Object.values(features)) {
      if (!f.enabled || f.is_core) continue;
      const missing = f.requires.find(k => !features[k]?.enabled);
      if (missing !== undefined) { f.enabled = false; f.reason = 'dependency_disabled'; f.blocked_by = missing; changed = true; }
    }
    if (!changed) break;
  }
  return { vendorId: input.vendorId, planCode: input.planCode, features };
}

/** Loads registry, dependencies, active-plan features and overrides for ONE vendor in a single D1 batch. */
export async function loadEntitlements(db: D1Database, vendorId: string): Promise<Entitlements> {
  const [reg, deps, plan, ovr, code] = await db.batch([
    db.prepare('SELECT key,name,description,category,kind,status,is_core,default_value_json,min_member_role,module_version,enforced,sort_order FROM feature_registry'),
    db.prepare('SELECT feature_key,requires_key FROM feature_dependencies'),
    db.prepare(`SELECT pf.feature_key,pf.feature_value_json FROM plan_features pf
      WHERE pf.plan_id = (SELECT s.plan_id FROM vendor_subscriptions s WHERE s.vendor_id=?1 AND s.status IN ('trialing','active','past_due') ORDER BY s.created_at DESC LIMIT 1)`).bind(vendorId),
    db.prepare('SELECT feature_key,value_json,reason,updated_at FROM vendor_feature_overrides WHERE vendor_id=?1').bind(vendorId),
    db.prepare(`SELECT p.code FROM vendor_subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.vendor_id=?1 AND s.status IN ('trialing','active','past_due') ORDER BY s.created_at DESC LIMIT 1`).bind(vendorId),
  ]);
  return computeEntitlements({
    vendorId,
    planCode: ((code.results as { code: string }[])[0]?.code) ?? null,
    registry: reg.results as unknown as RegistryRow[],
    dependencies: deps.results as unknown as DependencyRow[],
    plan: plan.results as unknown as PlanRow[],
    overrides: ovr.results as unknown as OverrideRow[],
  });
}

const ROLE_RANK = { staff: 0, manager: 1, owner: 2 } as const;
export const roleMeets = (have: keyof typeof ROLE_RANK, need: keyof typeof ROLE_RANK) => ROLE_RANK[have] >= ROLE_RANK[need];
