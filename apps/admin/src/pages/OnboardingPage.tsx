import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listOnboarding, type OnboardingSummary } from '../lib/api';

/** Super Admin view of how far every vendor is from handover. */
export function OnboardingPage() {
  const [rows, setRows] = useState<OnboardingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'in_progress' | 'ready'>('all');

  useEffect(() => {
    const ctl = new AbortController();
    listOnboarding(ctl.signal).then(setRows).catch((e) => { if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load onboarding.'); })
      .finally(() => { if (!ctl.signal.aborted) setLoading(false); });
    return () => ctl.abort();
  }, []);

  const shown = rows.filter((r) => filter === 'all' || (filter === 'ready' ? r.ready_for_handover : !r.ready_for_handover));
  return (
    <div className="stack">
      <div className="page-head">
        <h1 className="page-title">Vendor onboarding</h1>
        <p className="muted">Where every vendor stands between “closed the deal” and “handed over”. Open a vendor to invite them and go live.</p>
      </div>
      <div className="panel">
        <div className="panel-head">
          <h2>Vendors <span className="muted">({shown.length})</span></h2>
          <select className="text-input" aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} style={{ maxWidth: 200 }}>
            <option value="all">All</option><option value="in_progress">In progress</option><option value="ready">Ready for handover</option>
          </select>
        </div>
        {error && <p className="alert alert-error" role="alert">{error}</p>}
        {loading ? <p className="muted">Loading…</p> : shown.length === 0 ? (
          <p className="muted">{rows.length === 0 ? 'No vendors yet. Create one to start onboarding.' : 'No vendors match this filter.'} <Link className="link" to="/vendors/new">Add a vendor</Link></p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Business</th><th>Progress</th><th>Next step</th><th>Vendor</th><th /></tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.vendor_id}>
                    <td><strong>{r.business_name ?? r.owner_name}</strong><div className="muted">{r.email}</div></td>
                    <td style={{ minWidth: 140 }}>
                      <div className="progress"><span style={{ width: `${Math.round((r.steps_complete / r.steps_total) * 100)}%` }} /></div>
                      <small className="muted">{r.steps_complete}/{r.steps_total}</small>
                    </td>
                    <td>{r.ready_for_handover ? <span className="pill pill-ok">Ready for handover</span> : <><strong>{r.next_step?.label}</strong><div className="muted">{r.next_step?.evidence}</div></>}</td>
                    <td><span className="pill">{r.vendor_status.replace('_', ' ')}</span></td>
                    <td><Link className="btn btn-sm" to={`/vendors/${r.vendor_id}`}>Open</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
