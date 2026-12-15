import { Fragment, useCallback, useEffect, useState } from 'react';
import { can, type AdminDirectoryItem, type AdminRole, type AdminRoleHistoryItem } from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { listAdmins, listAdminRoleHistory, updateAdminRole } from '../lib/api';

const ROLE_LABEL: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support: 'Support',
};

export function AdminsPage() {
  const { admin } = useAdmin();
  const [rows, setRows] = useState<AdminDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [history, setHistory] = useState<AdminRoleHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const canView = admin ? can(admin.role, 'admins.view') : false;
  const canManage = admin ? can(admin.role, 'admins.manage') : false;

  const refresh = useCallback(() => {
    setLoading(true);
    listAdmins().then(setRows).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load admins'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  async function toggleHistory(row: AdminDirectoryItem) {
    if (historyFor === row.id) { setHistoryFor(null); setHistory([]); return; }
    setHistoryFor(row.id); setHistory([]); setHistoryLoading(true); setError('');
    try { setHistory(await listAdminRoleHistory(row.id)); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load role history'); }
    finally { setHistoryLoading(false); }
  }

  async function changeRole(row: AdminDirectoryItem, role: AdminRole) {
    const reason = window.prompt(`Reason for changing ${row.name}'s role?`);
    if (reason === null) return;
    setSaving(row.id); setError('');
    try {
      await updateAdminRole(row.id, role, reason);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Role update failed');
    } finally { setSaving(null); }
  }

  if (!canView) return <div className="panel"><h1 className="page-title">Access restricted</h1><p className="muted">Your role does not have permission to view platform administrators.</p></div>;

  return <div className="stack">
    <div><h1 className="page-title">Admin management</h1><p className="muted">Review platform administrators, access roles, and account security status.</p></div>
    {error && <div className="alert alert-error">{error}</div>}
    <section className="panel">
      <div className="panel-head"><h2>Platform administrators</h2><span className="muted">{rows.length} accounts</span></div>
      {loading ? <p className="muted">Loading administrators…</p> : <div className="table-wrap"><table className="table">
        <thead><tr><th>Name</th><th>Email address</th><th>Role</th><th>Verification</th><th>2FA</th><th>Joined</th><th>History</th></tr></thead>
        <tbody>{rows.map((row) => <Fragment key={row.id}><tr>
          <td><strong>{row.name}</strong></td><td>{row.email}</td>
          <td>{canManage && row.id !== admin?.id ? <select className="input" style={{width:150,textTransform:'none'}} value={row.role} disabled={saving === row.id} onChange={(e) => changeRole(row, e.target.value as AdminRole)}>{(['super_admin','admin','support'] as AdminRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select> : <span className="badge">{ROLE_LABEL[row.role]}</span>}</td>
          <td><span className={row.email_verified ? 'pill pill-ok' : 'pill pill-bad'}>{row.email_verified ? 'Verified' : 'Unverified'}</span></td>
          <td><span className={row.two_factor_enabled ? 'pill pill-ok' : 'pill pill-bad'}>{row.two_factor_enabled ? 'Enabled' : 'Not enabled'}</span></td>
          <td>{new Date(row.created_at).toLocaleDateString()}</td>
          <td><button type="button" className="btn btn-sm" onClick={() => toggleHistory(row)}>{historyFor === row.id ? 'Hide' : 'View'}</button></td>
        </tr>{historyFor === row.id && <tr key={`${row.id}-history`}><td colSpan={7}>
          {historyLoading ? <p className="muted">Loading role history…</p> : history.length === 0 ? <p className="muted">No role changes recorded.</p> : <div className="stack">
            {history.map((item) => <div className="status-row" key={item.id}>
              <span><strong>{ROLE_LABEL[item.previous_role]}</strong> → <strong>{ROLE_LABEL[item.new_role]}</strong>{item.reason ? <span className="muted"> · {item.reason}</span> : null}</span>
              <span className="muted">{new Date(item.created_at).toLocaleString()}</span>
            </div>)}
          </div>}
        </td></tr>}</Fragment> )}</tbody>
      </table></div>}
      {!loading && rows.length === 0 && <div className="empty">No administrator accounts found.</div>}
    </section>
    <p className="hint">New administrator invitations and account creation are not part of this phase. Role changes are recorded in the admin role history.</p>
  </div>;
}
