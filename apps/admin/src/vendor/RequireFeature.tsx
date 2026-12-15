import type { ReactNode } from 'react';
import { useOutletContext } from 'react-router-dom';

export type FeatureMap = Record<string, { enabled: boolean; limit: number | null; reason: string | null; name: string }>;

/** UI guard only. The API enforces the same rule, so a direct request to a disabled feature still returns 403. */
export function RequireFeature({ feature, children }: { feature: string; children: ReactNode }) {
  const { features } = useOutletContext<{ features: FeatureMap | null }>();
  if (!features) return <section className="vendor-card">Checking your plan…</section>;
  if (features[feature]?.enabled) return <>{children}</>;
  return <section className="vendor-card"><h2>{features[feature]?.name ?? 'This feature'} is not available</h2>
    <p className="muted">It is not included in your current plan. Contact the platform team if you would like it enabled.</p></section>;
}
