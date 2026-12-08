import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ACCOUNT_STATUS_LABELS,
  VENDOR_STATUSES,
  can,
  type VendorStatus,
} from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { listVendors, type VendorListItem } from '../lib/api';

function statusPillClass(status: VendorStatus, archived: boolean): string {
  if (archived) return 'pill pill-bad';
  if (status === 'active') return 'pill pill-ok';
  if (status === 'suspended' || status === 'rejected') return 'pill pill-bad';
  return 'pill';
}

export function VendorsPage() {
  const { admin } = useAdmin();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQ = searchParams.get('q') ?? '';
  const initialStatus = searchParams.get('status') ?? '';
  const initialCategory = searchParams.get('category') ?? '';
  const initialArchived = searchParams.get('includeArchived') === 'true';

  const [queryInput, setQueryInput] = useState(initialQ);
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [categoryFilter, setCategoryFilter] = useState(initialCategory);
  const [includeArchived, setIncludeArchived] = useState(initialArchived);

  const [vendors, setVendors] = useState<VendorListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQueryInput(searchParams.get('q') ?? '');
    setStatusFilter(searchParams.get('status') ?? '');
    setCategoryFilter(searchParams.get('category') ?? '');
    setIncludeArchived(searchParams.get('includeArchived') === 'true');
  }, [searchParams]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    listVendors(
      {
        q: queryInput,
        status: statusFilter,
        category: categoryFilter,
        includeArchived,
      },
      controller.signal
    )
      .then((rows) => {
        setVendors(rows);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : 'Failed to load vendors';
        setError(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [queryInput, statusFilter, categoryFilter, includeArchived]);

  function syncUrl(next: {
    q?: string;
    status?: string;
    category?: string;
    includeArchived?: boolean;
  }) {
    const params = new URLSearchParams();
    const qVal = (next.q ?? queryInput).trim();
    const statusVal = (next.status ?? statusFilter).trim();
    const categoryVal = (next.category ?? categoryFilter).trim();
    const archivedVal = next.includeArchived ?? includeArchived;

    if (qVal) params.set('q', qVal);
    if (statusVal) params.set('status', statusVal);
    if (categoryVal) params.set('category', categoryVal);
    if (archivedVal) params.set('includeArchived', 'true');
    setSearchParams(params, { replace: true });
  }

  const canCreate = admin ? can(admin.role, 'vendors.create') : false;

  return (
    <div className="stack">
      <div className="panel">
        <div className="panel-head">
          <div>
            <h2 className="page-title">Vendors</h2>
            <p className="muted">
              Search, filter, and manage hair and fashion vendor accounts.
            </p>
          </div>
          {canCreate && (
            <Link to="/vendors/new" className="btn btn-primary">
              Add vendor
            </Link>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '10px',
            alignItems: 'center',
            marginBottom: '12px',
          }}
        >
          <input
            type="search"
            className="input"
            style={{ width: '240px', maxWidth: '100%', textTransform: 'none' }}
            placeholder="Search name, email, business, WhatsApp..."
            value={queryInput}
            onChange={(e) => {
              const val = e.target.value;
              setQueryInput(val);
              syncUrl({ q: val });
            }}
          />

          <input
            type="text"
            className="input"
            style={{ width: '180px', maxWidth: '100%', textTransform: 'none' }}
            placeholder="Filter category..."
            value={categoryFilter}
            onChange={(e) => {
              const val = e.target.value;
              setCategoryFilter(val);
              syncUrl({ category: val });
            }}
          />

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '13px',
              color: 'var(--text-muted)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => {
                const checked = e.target.checked;
                setIncludeArchived(checked);
                syncUrl({ includeArchived: checked });
              }}
            />
            Include archived
          </label>
        </div>

        <div className="chips" style={{ justifyContent: 'flex-start' }}>
          <button
            type="button"
            className={`chip ${statusFilter === '' ? 'nav-item active' : ''}`}
            onClick={() => {
              setStatusFilter('');
              syncUrl({ status: '' });
            }}
          >
            All
          </button>
          {VENDOR_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              className={`chip ${statusFilter === st ? 'nav-item active' : ''}`}
              onClick={() => {
                const nextStatus = statusFilter === st ? '' : st;
                setStatusFilter(nextStatus);
                syncUrl({ status: nextStatus });
              }}
            >
              {ACCOUNT_STATUS_LABELS[st]}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>Vendor Directory</h2>
          <span className="muted">
            {loading
              ? 'Loading...'
              : `${vendors.length} vendor${vendors.length === 1 ? '' : 's'}`}
          </span>
        </div>

        {error && <div className="notice">Error: {error}</div>}

        {!loading && !error && vendors.length === 0 ? (
          <div className="empty">
            <p className="empty-strong">No matching vendors found</p>
            <p className="muted">
              Try clearing your search or status filter, or create a new vendor.
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Business / Owner</th>
                  <th>Contact</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {vendors.map((v) => {
                  const isArchived = Boolean(v.archived_at);
                  return (
                    <tr key={v.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>
                          {v.business_name || v.owner_name}
                        </div>
                        <div className="muted" style={{ fontSize: '12.5px' }}>
                          {v.owner_name} · {v.email}
                        </div>
                      </td>
                      <td>
                        <div>{v.whatsapp || v.phone || '—'}</div>
                        <div className="muted" style={{ fontSize: '12.5px' }}>
                          {v.instagram
                            ? `@${v.instagram.replace(/^@/, '')}`
                            : v.location || '—'}
                        </div>
                      </td>
                      <td>{v.category || '—'}</td>
                      <td>
                        <span className={statusPillClass(v.status, isArchived)}>
                          {isArchived
                            ? 'Archived'
                            : ACCOUNT_STATUS_LABELS[v.status]}
                        </span>
                      </td>
                      <td>
                        <Link to={`/vendors/${v.id}`} className="btn btn-sm">
                          Open
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
