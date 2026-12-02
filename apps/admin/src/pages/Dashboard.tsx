import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Globe,
  Hammer,
  Package,
  Plus,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { HealthResponse } from '@platform/shared';
import { fetchHealth } from '../lib/api';

interface StatDef {
  label: string;
  description: string;
  icon: LucideIcon;
  to: string;
}

// Values are intentionally absent: they come from the API once the vendor and
// product tables exist. Until then every card shows "—", never invented numbers.
const STATS: StatDef[] = [
  { label: 'Total vendors', description: 'All registered vendors', icon: Users, to: '/vendors' },
  { label: 'Active vendors', description: 'Approved and active', icon: UserCheck, to: '/vendors?status=active' },
  { label: 'Pending approvals', description: 'Applications awaiting review', icon: Clock, to: '/vendors?status=pending' },
  { label: 'Suspended accounts', description: 'Suspended vendor accounts', icon: UserX, to: '/vendors?status=suspended' },
  { label: 'Active storefronts', description: 'Published storefronts', icon: Globe, to: '/storefronts?status=published' },
  { label: 'Storefronts in development', description: 'Being prepared', icon: Hammer, to: '/storefronts?status=in_development' },
  { label: 'Total products', description: 'Across all vendors', icon: Package, to: '/products' },
  { label: 'New registrations', description: 'This week', icon: UserPlus, to: '/vendors?registered=this_week' },
];

const STOREFRONT_OVERVIEW = [
  { label: 'Published', status: 'published' },
  { label: 'In development', status: 'in_development' },
  { label: 'Draft', status: 'draft' },
  { label: 'Suspended', status: 'suspended' },
];

function greeting(date: Date): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; data: HealthResponse }
  | { kind: 'down' };

function useHealth(): HealthState {
  const [state, setState] = useState<HealthState>({ kind: 'loading' });
  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal)
      .then((data) => setState({ kind: 'ok', data }))
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') setState({ kind: 'down' });
      });
    return () => ctrl.abort();
  }, []);
  return state;
}

function HealthPill({ state }: { state: HealthState }) {
  if (state.kind === 'loading') return <span className="pill">Checking API…</span>;
  if (state.kind === 'down') return <span className="pill pill-bad">API unreachable</span>;
  const { database, storage } = state.data.checks;
  const part = (name: string, c: { configured: boolean; ok: boolean }) =>
    !c.configured ? `${name}: not configured` : c.ok ? `${name}: ok` : `${name}: error`;
  return (
    <span className="pill pill-ok" title={`${part('Database', database)} · ${part('Storage', storage)}`}>
      API online · {part('DB', database)} · {part('R2', storage)}
    </span>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return (
    <tr>
      <td colSpan={cols} className="empty-cell">
        {text}
      </td>
    </tr>
  );
}

export function Dashboard() {
  const now = new Date();
  const health = useHealth();
  const dateText = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="dashboard">
      <section className="welcome">
        <div>
          <h1 className="page-title">{greeting(now)}, Administrator</h1>
          <p className="muted">{dateText}</p>
          <p className="muted">
            Your central overview of vendors, storefronts and platform activity. Figures appear as
            soon as the vendor data is connected.
          </p>
          <HealthPill state={health} />
        </div>
        <div className="actions">
          <Link to="/vendors/new" className="btn btn-primary">
            <Plus size={16} aria-hidden="true" /> Add vendor
          </Link>
          <Link to="/vendors?status=pending" className="btn">
            View pending approvals
          </Link>
        </div>
      </section>

      <div className="notice" role="note">
        <strong>No platform data yet.</strong> Vendors, products and storefronts are not stored yet,
        so every figure below shows “—” rather than a placeholder number. Sign-in is also not built
        yet, so this screen is open; do not deploy it publicly until authentication is added.
      </div>

      <section className="stat-grid" aria-label="Platform statistics">
        {STATS.map(({ label, description, icon: Icon, to }) => (
          <Link to={to} className="stat" key={label}>
            <span className="stat-icon" aria-hidden="true">
              <Icon size={18} />
            </span>
            <span className="stat-label">{label}</span>
            <span className="stat-value" aria-label={`${label}: no data yet`}>
              —
            </span>
            <span className="stat-desc">{description}</span>
          </Link>
        ))}
      </section>

      <Panel
        title="Pending approvals"
        action={
          <Link to="/vendors?status=pending" className="link">
            View all
          </Link>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Business name</th>
                <th>Vendor name</th>
                <th>Registered</th>
                <th>Verification</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <EmptyRow cols={5} text="No applications awaiting review." />
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="two-col">
        <Panel title="Storefront overview">
          <ul className="status-list">
            {STOREFRONT_OVERVIEW.map((s) => (
              <li key={s.status}>
                <Link to={`/storefronts?status=${s.status}`} className="status-row">
                  <span>{s.label}</span>
                  <span className="muted">—</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="hint">Charts are optional and will be switchable from dashboard settings.</p>
        </Panel>

        <Panel
          title="Recent activity"
          action={
            <Link to="/activity" className="link">
              Full activity log
            </Link>
          }
        >
          <div className="empty">
            <strong>No activity recorded yet</strong>
            <span>Registrations, product changes and publishing events will appear here.</span>
          </div>
        </Panel>
      </div>

      <Panel
        title="Recent registrations"
        action={
          <Link to="/vendors" className="link">
            All vendors
          </Link>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Business name</th>
                <th>Vendor name</th>
                <th>Registered</th>
                <th>Verification</th>
                <th>Account status</th>
              </tr>
            </thead>
            <tbody>
              <EmptyRow cols={5} text="No vendors registered yet." />
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
