import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ACCOUNT_STATUS_LABELS,
  VENDOR_STATUSES,
  can,
  type VendorStatus,
} from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { listVendors, type VendorListItem } from '../lib/api';

function statusPillClass(status: VendorStatus): string {
  if (status === 'active') return 'pill pill-ok';
  if (status === 'suspended' || status === 'rejected') return 'pill pill-bad';
  return 'pill';
}

export function DashboardPage() {
  const { admin } = useAdmin();
  const [vendors, setVendors] = useState<VendorListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    listVendors({}, controller.signal)
      .then((rows) => {
        setVendors(rows);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load vendor metrics.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const countsByStatus = useMemo(() => {
    const map: Record<VendorStatus, number> = {
      pending: 0,
      awaiting_information: 0,
      active: 0,
      suspended: 0,
      rejected: 0,
    };
    for (const v of vendors) {
      map[v.status] = (map[v.status] ?? 0) + 1;
    }
    return map;
  }, [vendors]);

  const totalVendors = vendors.length;
  const pendingCount = countsByStatus.pending + countsByStatus.awaiting_information;
  const activeCount = countsByStatus.active;
  const suspendedCount = countsByStatus.suspended;

  const pendingVendors = useMemo(
    () =>
      vendors.filter(
        (v) => v.status === 'pending' || v.status === 'awaiting_information'
      ),
    [vendors]
  );

  const canCreate = admin ? can(admin.role, 'vendors.create') : false;

  return (
    <div className="dashboard">
      <div className="welcome">
        <div>
          <h2 className="page-title">
            Welcome back{admin?.name ? `, ${admin.name}` : ''}
          </h2>
          <p className="muted">
            Monitor vendor onboarding, review pending approvals, and manage platform accounts.
          </p>
        </div>

        <div className="actions">
          <Link to="/vendors" className="btn btn-sm">
            All vendors
          </Link>
          <Link to="/vendors?status=pending" className="btn btn-sm">
            Pending queue
          </Link>
          {canCreate && (
            <Link to="/vendors/new" className="btn btn-primary btn-sm">
              Add vendor
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="notice dashboard-notice">
          Could not load live vendor summary: {error}
        </div>
      )}

      <div className="stat-grid">
        <Link to="/vendors" className="stat" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="stat-label">Total Vendors</span>
          <span className="stat-icon" aria-hidden="true">V</span>
          <span className="stat-value">{loading ? '—' : totalVendors}</span>
          <span className="stat-desc">Active directory records</span>
        </Link>

        <Link to="/vendors?status=pending" className="stat" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="stat-label">Pending Review</span>
          <span className="stat-icon" aria-hidden="true">P</span>
          <span className="stat-value">{loading ? '—' : pendingCount}</span>
          <span className="stat-desc">Pending + awaiting info</span>
        </Link>

        <Link to="/vendors?status=active" className="stat" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="stat-label">Active Vendors</span>
          <span className="stat-icon" aria-hidden="true">A</span>
          <span className="stat-value">{loading ? '—' : activeCount}</span>
          <span className="stat-desc">Approved & operational</span>
        </Link>

        <Link to="/vendors?status=suspended" className="stat" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span className="stat-label">Suspended</span>
          <span className="stat-icon" aria-hidden="true">S</span>
          <span className="stat-value">{loading ? '—' : suspendedCount}</span>
          <span className="stat-desc">Temporarily paused</span>
        </Link>
      </div>

      <div className="two-col">
        <div className="panel">
          <div className="panel-head">
            <h2>Vendor Status Pipeline</h2>
            <span className="muted">
              {loading ? 'Syncing...' : `${totalVendors} total`}
            </span>
          </div>

          <div className="stack">
            {VENDOR_STATUSES.map((st) => {
              const count = countsByStatus[st] ?? 0;
              const pct = totalVendors > 0 ? Math.round((count / totalVendors) * 100) : 0;
              return (
                <div key={st} className="stack" style={{ gap: '6px' }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '13.5px',
                    }}
                  >
                    <Link
                      to={`/vendors?status=${encodeURIComponent(st)}`}
                      style={{ fontWeight: 600, color: 'inherit', textDecoration: 'none' }}
                    >
                      {ACCOUNT_STATUS_LABELS[st]}
                    </Link>
                    <span className="muted">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="progress">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Pending Approvals</h2>
            <Link to="/vendors?status=pending" className="btn btn-sm">
              View all
            </Link>
          </div>

          {loading ? (
            <p className="muted">Loading pending vendors...</p>
          ) : pendingVendors.length === 0 ? (
            <div className="empty">
              <p className="empty-strong">No vendors waiting for review</p>
              <p className="muted">All pending and awaiting-information requests are clear.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Vendor</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingVendors.slice(0, 6).map((v) => (
                    <tr key={v.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {v.business_name || v.owner_name}
                        </div>
                        <div className="muted" style={{ fontSize: '12.5px' }}>
                          {v.owner_name} · {v.category || 'General'}
                        </div>
                      </td>
                      <td>
                        <span className={statusPillClass(v.status)}>
                          {ACCOUNT_STATUS_LABELS[v.status]}
                        </span>
                      </td>
                      <td>
                        <Link to={`/vendors/${v.id}`} className="btn btn-sm">
                          Review
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
