import { useCallback, useEffect, useState } from 'react';
import { ApiError, clearVendorFeature, getVendorFeatures, setVendorFeature, type EffectiveFeature } from '../lib/api';

interface Props { vendorId: string; canEdit: boolean }

const SOURCE: Record<string, string> = { core: 'Always on', override: 'Set for this vendor', plan: 'From plan', default: 'Platform default' };
const WHY: Record<string, string> = {
  not_entitled: 'Not included', not_released: 'Module not released yet', dependency_disabled: 'Needs another feature', invalid_value: 'Invalid stored value (blocked)',
};

export function VendorFeaturesPanel({ vendorId, canEdit }: Props) {
  const [plan, setPlan] = useState<string | null>(null);
  const [features, setFeatures] = useState<EffectiveFeature[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { const r = await getVendorFeatures(vendorId); setPlan(r.plan); setFeatures(r.features); setError(''); }
    catch (e) { setError(e instanceof ApiError ? e.code : 'Could not load features'); }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key); setError('');
    try { await fn(); await load(); } catch (e) { setError(e instanceof ApiError ? e.code : 'Update failed'); } finally { setBusy(''); }
  };
  const toggle = (f: EffectiveFeature) => {
    const reason = window.prompt(`Reason for ${f.enabled ? 'disabling' : 'enabling'} “${f.name}” for this vendor (optional):`) ?? null;
    if (reason === null) return;
    void run(f.key, () => setVendorFeature(vendorId, f.key, !(f.override?.value ?? f.enabled), reason));
  };
  const setLimit = (f: EffectiveFeature) => {
    const raw = window.prompt(`New limit for “${f.name}” (whole number, -1 = unlimited):`, String(f.limit ?? ''));
    if (raw === null) return;
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < -1) { setError('Enter a whole number, or -1 for unlimited.'); return; }
    void run(f.key, () => setVendorFeature(vendorId, f.key, n));
  };

  return (
    <section className="card">
      <h2>Features and limits</h2>
      <p className="muted">Plan: <strong>{plan ?? 'none'}</strong>. Changes apply to this vendor’s portal and API immediately. Order of authority: vendor setting, then plan, then platform default.</p>
      {error && <div className="notice">Error: {error}</div>}
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Feature</th><th>Status for vendor</th><th>Source</th>{canEdit && <th></th>}</tr></thead>
        <tbody>{features.map(f => (
          <tr key={f.key}>
            <td><strong>{f.name}</strong>{f.status !== 'available' && <span className="muted"> · {f.status}</span>}{!f.enforced && <span className="muted"> · not enforced yet</span>}<div className="muted">{f.description}</div></td>
            <td>{f.kind === 'limit' ? (f.limit === -1 ? 'Unlimited' : f.limit) : f.enabled ? 'On' : 'Off'}{!f.enabled && f.reason ? <div className="muted">{WHY[f.reason]}{f.blocked_by ? `: ${f.blocked_by}` : ''}</div> : null}</td>
            <td>{SOURCE[f.source]}{f.override?.reason ? <div className="muted">“{f.override.reason}”</div> : null}</td>
            {canEdit && <td>{f.is_core ? null : <>
              {f.kind === 'boolean'
                ? <button type="button" className="btn btn-sm" disabled={busy === f.key} onClick={() => toggle(f)}>{(f.override?.value ?? f.enabled) ? 'Disable' : 'Enable'}</button>
                : <button type="button" className="btn btn-sm" disabled={busy === f.key} onClick={() => setLimit(f)}>Set limit</button>}
              {f.override && <button type="button" className="btn btn-sm" disabled={busy === f.key} onClick={() => void run(f.key, () => clearVendorFeature(vendorId, f.key))}>Reset to plan</button>}
            </>}</td>}
          </tr>))}</tbody>
      </table></div>
    </section>
  );
}
