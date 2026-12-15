import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { authClient } from '../lib/auth-client';
import type { VendorMembership } from './VendorGate';
import type { FeatureMap } from './RequireFeature';

interface Workspace { id: string; owner_name: string; email: string; phone: string | null; whatsapp: string | null; status: string; business_name: string | null; category: string | null; instagram: string | null; location: string | null }

export function VendorPortal() {
  const { data } = authClient.useSession();
  const navigate = useNavigate();
  const [memberships, setMemberships] = useState<VendorMembership[]>([]);
  const [vendorId, setVendorId] = useState('');
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [features, setFeatures] = useState<FeatureMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fetch('/api/vendor/me', { credentials: 'include' }).then(async r => {
      const payload = await r.json();
      if (!r.ok) throw new Error(payload.error || 'Could not load vendor memberships');
      return payload.memberships as VendorMembership[];
    }).then(items => {
      if (!live) return;
      setMemberships(items);
      if (items.length) setVendorId(items[0].vendor_id);
      else setError('No active vendor membership was found for this account.');
    }).catch(e => live && setError(e.message || 'Unable to load workspace')).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!vendorId) return;
    let live = true;
    fetch('/api/vendor/workspace', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } }).then(async r => {
      const payload = await r.json();
      if (!r.ok) throw new Error(payload.error || 'Could not load workspace');
      return payload.vendor as Workspace;
    }).then(v => live && setWorkspace(v)).catch(e => live && setError(e.message || 'Unable to load workspace'));
    return () => { live = false; };
  }, [vendorId]);

  useEffect(() => {
    if (!vendorId) return;
    let live = true;
    setFeatures(null);
    fetch('/api/vendor/features', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } })
      .then(async r => { const payload = await r.json(); if (!r.ok) throw new Error(payload.error || 'features'); return payload.features as FeatureMap; })
      .then(f => live && setFeatures(f)).catch(() => live && setFeatures({}));
    return () => { live = false; };
  }, [vendorId]);
  const on = (key: string) => Boolean(features?.[key]?.enabled);

  const selected = useMemo(() => memberships.find(m => m.vendor_id === vendorId), [memberships, vendorId]);
  const user = data?.user;
  const signOut = async () => { await authClient.signOut(); window.location.assign('/login'); };

  if (loading) return <div className="splash">Loading vendor workspace…</div>;
  return <div className="vendor-app">
    <aside className="vendor-sidebar">
      <div className="vendor-brand"><span className="vendor-brand-mark">V</span><span><strong>Vendor Portal</strong><small>Business workspace</small></span></div>
      <div className="vendor-switcher"><label htmlFor="vendor-workspace-select">WORKSPACE</label><select id="vendor-workspace-select" value={vendorId} onChange={e => { setVendorId(e.target.value); setWorkspace(null); setError(''); }}>
        {memberships.map(m => <option key={m.vendor_id} value={m.vendor_id}>{m.business_name || 'My business'}</option>)}
      </select></div>
      <nav className="vendor-nav">
        <NavLink end to="/vendor">Overview</NavLink>
        {on('products') && <NavLink to="/vendor/products">Products</NavLink>}
        {on('orders') && <NavLink to="/vendor/orders">Orders</NavLink>}
        {on('customers') && <NavLink to="/vendor/customers">Customers</NavLink>}
        {on('analytics.basic') && <NavLink to="/vendor/analytics">Analytics</NavLink>}
        {on('business_library') && <NavLink to="/vendor/library">Business Library</NavLink>}
        <NavLink to="/vendor/settings">Business settings</NavLink>
        <NavLink to="/vendor/subscription">Plan & subscription</NavLink>
        {on('storefront.bespoke') && <NavLink to="/vendor/storefront-integration">Custom website integration</NavLink>}
      </nav>
      <div className="vendor-sidebar-bottom"><div className="vendor-user"><span className="vendor-avatar">{(user?.name || user?.email || 'V').slice(0,1).toUpperCase()}</span><span><strong>{user?.name || 'Vendor account'}</strong><small>{selected?.member_role || 'Member'}</small></span></div><button className="vendor-signout" onClick={signOut}>Sign out</button></div>
    </aside>
    <main className="vendor-main"><header className="vendor-topbar"><div><span className="muted">Workspace</span><strong>{workspace?.business_name || selected?.business_name || 'Your business'}</strong></div><span className={`vendor-status status-${workspace?.status || selected?.vendor_status || 'pending'}`}>{workspace?.status || selected?.vendor_status || 'Loading'}</span></header>
      <div className="vendor-content">{error && <div className="vendor-alert">{error}</div>}{workspace ? <Outlet context={{ workspace, vendorId, membership: selected, features }} /> : <section className="vendor-panel"><h1>Welcome to your workspace</h1><p className="muted">Your business workspace is being prepared.</p></section>}</div>
    </main>
  </div>;
}
