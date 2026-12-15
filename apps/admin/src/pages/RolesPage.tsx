import { useEffect, useState } from 'react';
import { can } from '@platform/shared';
import { useAdmin } from '../auth/AuthContext';
import { listAdminRoles } from '../lib/api';

export function RolesPage() {
  const { admin } = useAdmin();
  const [roles, setRoles] = useState<Array<{role:string;permissions:string[]}>>([]);
  const [error, setError] = useState('');
  useEffect(() => { const controller = new AbortController(); listAdminRoles(controller.signal).then(setRoles).catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load roles'); }); return () => controller.abort(); }, []);
  if (!admin || !can(admin.role, 'roles.view')) return <div className="panel"><h1 className="page-title">Access restricted</h1><p className="muted">Your role does not have permission to view role definitions.</p></div>;
  return <div className="stack">
    <div><h1 className="page-title">Roles & permissions</h1><p className="muted">The current platform access matrix. Permissions are code-defined in this phase.</p></div>
    {error && <div className="alert alert-error">{error}</div>}
    <div className="two-col">{roles.map((item) => <section className="panel" key={item.role}>
      <div className="panel-head"><h2>{item.role.replace('_',' ').replace(/\b\w/g, (c) => c.toUpperCase())}</h2><span className="badge">{item.permissions.length} permissions</span></div>
      <ul className="status-list">{item.permissions.map((permission) => <li key={permission}><div className="status-row"><span>{permission}</span><span className="pill pill-ok">Allowed</span></div></li>)}</ul>
    </section>)}</div>
    <div className="notice">Role definitions are fixed in <code>packages/shared</code>. Editing individual permission assignments is intentionally deferred until the database-backed permissions phase.</div>
  </div>;
}
