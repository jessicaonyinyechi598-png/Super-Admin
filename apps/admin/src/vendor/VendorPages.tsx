import { useOutletContext } from 'react-router-dom';
import { useEffect, useState } from 'react';
import type { VendorMembership } from './VendorGate';
interface Workspace { id: string; owner_name: string; email: string; phone: string | null; whatsapp: string | null; status: string; business_name: string | null; category: string | null; instagram: string | null; location: string | null }
interface Context { workspace: Workspace; vendorId: string; membership: VendorMembership | undefined }
interface OverviewData {
  summary: { products_count: number | null; orders_count: number | null; open_orders_count: number | null; customers_count: number | null; revenue_30d: Array<{ total_minor: number; currency: string }> };
  recent_orders: Array<{ id: string; order_number: string; customer_name: string; total_minor: number; currency: string; order_status: string; payment_status: string; ordering_channel: string; created_at: string }>;
}

const formatMoney = (minor: number, currency: string) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'NGN', maximumFractionDigits: 2,
}).format(minor / 100);

export function VendorOverview() {
  const { workspace, membership, vendorId } = useOutletContext<Context>();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [storefront, setStorefront] = useState<{ slug: string; status: string } | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    fetch('/api/vendor/storefront', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } })
      .then(async r => (r.ok ? (await r.json()).storefront as { slug: string; status: string } : null))
      .then(v => { if (live) setStorefront(v); })
      .catch(() => { if (live) setStorefront(null); });
    return () => { live = false; };
  }, [vendorId]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    fetch('/api/vendor/overview', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || 'Could not load business overview');
        return payload as OverviewData;
      })
      .then(payload => { if (live) { setData(payload); setError(''); } })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : 'Could not load business overview'); })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [vendorId]);

  const summary = data?.summary;
  return <><div className="vendor-page-heading"><div><p className="vendor-eyebrow">YOUR BUSINESS</p><h1>Good to see you, {workspace.owner_name.split(' ')[0]}</h1><p className="muted">Here’s your business workspace at a glance.</p></div></div>
    {workspace.status !== 'active' && <div className="vendor-notice"><strong>Your account is {workspace.status.replace('_',' ')}.</strong><p>You can prepare your business information while the platform team completes the review. Your public storefront is not active yet.</p></div>}
    {error && <div className="vendor-alert">{error}</div>}
    <div className="vendor-stats">
      <article><span>Products</span><strong>{loading ? '…' : summary?.products_count ?? '—'}</strong><small>Active catalogue items</small></article>
      <article><span>Orders</span><strong>{loading ? '…' : summary?.orders_count ?? '—'}</strong><small>{summary?.open_orders_count ?? 0} need attention</small></article>
      <article><span>Customers</span><strong>{loading ? '…' : summary?.customers_count ?? '—'}</strong><small>Saved customer records</small></article>
      <article><span>Revenue · 30 days</span><strong>{loading ? '…' : (summary?.revenue_30d.length ? summary.revenue_30d.map(item => formatMoney(item.total_minor, item.currency)).join(' · ') : formatMoney(0, 'NGN'))}</strong><small>Paid and offline orders</small></article>
    </div>
    <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Your storefront</h2><p className="muted">{storefront === undefined ? 'Checking storefront…' : storefront && storefront.status === 'active' && workspace.status === 'active' ? 'Your customers can browse and order here.' : 'Your storefront is not public yet. The platform team will switch it on once your products and WhatsApp details are ready.'}</p></div>{storefront && storefront.status === 'active' && workspace.status === 'active' ? <a className="vendor-readonly" href={`/s/${storefront.slug}`} target="_blank" rel="noreferrer">Open storefront</a> : <span className="vendor-readonly">{storefront ? 'Not live yet' : '—'}</span>}</div>{storefront && <p className="muted small-note">Link: {window.location.origin}/s/{storefront.slug}</p>}</section>
    <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Recent orders</h2><p className="muted">The latest orders across WhatsApp and website checkout.</p></div><a className="vendor-readonly" href="/vendor/orders">View all orders</a></div>
      {loading ? <p className="muted">Loading recent orders…</p> : data?.recent_orders.length ? <div className="vendor-product-list">{data.recent_orders.map(order => <div className="vendor-product-row" key={order.id}><div className="vendor-product-main"><strong>#{order.order_number} · {order.customer_name}</strong><span>{order.ordering_channel === 'whatsapp' ? 'WhatsApp' : 'Website'} · {new Date(order.created_at).toLocaleDateString()}</span><small>{order.order_status.replace('_',' ')} · payment {order.payment_status}</small></div><div className="vendor-product-price">{formatMoney(order.total_minor, order.currency)}</div></div>)}</div> : <p className="muted">No orders have been received yet. Your new orders will appear here.</p>}
    </section>
    <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Business profile</h2><p className="muted">The basic details currently associated with your account.</p></div><a className="vendor-readonly" href="/vendor/settings">Edit in business settings</a></div><div className="vendor-profile-grid"><div><label>Business name</label><p>{workspace.business_name || 'Not provided'}</p></div><div><label>Category</label><p>{workspace.category || 'Not provided'}</p></div><div><label>Contact email</label><p>{workspace.email}</p></div><div><label>Phone</label><p>{workspace.phone || 'Not provided'}</p></div><div><label>WhatsApp</label><p>{workspace.whatsapp || 'Not provided'}</p></div><div><label>Instagram</label><p>{workspace.instagram || 'Not provided'}</p></div><div><label>Location</label><p>{workspace.location || 'Not provided'}</p></div><div><label>Your access</label><p>{membership?.member_role || 'Member'}</p></div></div></section>
  </>;
}

export function VendorSettingsPage() {
  const { workspace, vendorId, membership } = useOutletContext<Context & { vendorId: string }>();
  const [form, setForm] = useState({ owner_name: workspace.owner_name || '', business_name: workspace.business_name || '', phone: workspace.phone || '', whatsapp: workspace.whatsapp || '', category: workspace.category || '', instagram: workspace.instagram || '', location: workspace.location || '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [paymentConfigured, setPaymentConfigured] = useState(false);
  const [paymentMode, setPaymentMode] = useState<'test'|'live'>('test');
  const [paymentKey, setPaymentKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [paymentMessage, setPaymentMessage] = useState('');
  const [paymentError, setPaymentError] = useState('');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const canEdit = membership?.member_role === 'owner' || membership?.member_role === 'manager';
  const isOwner = membership?.member_role === 'owner';
  useEffect(() => { fetch('/api/vendor/payments/paystack', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } }).then(r => r.json()).then((x:any) => { setPaymentConfigured(Boolean(x.configured && x.enabled)); if (x.mode === 'test' || x.mode === 'live') setPaymentMode(x.mode); }).catch(() => undefined); }, [vendorId]);
  const savePaymentSettings = async (event: React.FormEvent) => { event.preventDefault(); setPaymentBusy(true); setPaymentMessage(''); setPaymentError(''); try { const response = await fetch('/api/vendor/payments/paystack', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Vendor-ID': vendorId }, body: JSON.stringify({ secret_key: paymentKey, webhook_secret: webhookSecret || undefined, mode: paymentMode }) }); const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not save Paystack settings'); setPaymentConfigured(true); setPaymentKey(''); setWebhookSecret(''); setPaymentMessage('Paystack settings saved securely.'); } catch (e) { setPaymentError(e instanceof Error ? e.message : 'Could not save payment settings'); } finally { setPaymentBusy(false); } };
  const update = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try {
      const response = await fetch('/api/vendor/workspace', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Vendor-ID': vendorId }, body: JSON.stringify(form) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Could not save business settings');
      setMessage('Business profile saved successfully.');
      window.location.reload();
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save business settings'); }
    finally { setBusy(false); }
  };
  return <><div className="vendor-page-heading"><div><p className="vendor-eyebrow">BUSINESS PROFILE</p><h1>Business settings</h1><p className="muted">Keep your business information and customer contact details up to date.</p></div></div>
    {error && <div className="vendor-alert">{error}</div>}{message && <div className="vendor-notice">{message}</div>}
    <form className="vendor-panel" onSubmit={save}><div className="vendor-panel-heading"><div><h2>Business information</h2><p className="muted">These details will be used by your vendor workspace and, later, your storefront.</p></div><span className="vendor-readonly">{canEdit ? 'Editable' : 'View only'}</span></div>
      <div className="vendor-form-grid">
        <label>Business name<input required maxLength={160} disabled={!canEdit} value={form.business_name} onChange={e => update('business_name', e.target.value)} /></label>
        <label>Business owner/contact name<input required maxLength={120} disabled={!canEdit} value={form.owner_name} onChange={e => update('owner_name', e.target.value)} /></label>
        <label>Business email<input disabled value={workspace.email} /></label>
        <label>Phone number<input maxLength={40} disabled={!canEdit} value={form.phone} onChange={e => update('phone', e.target.value)} placeholder="e.g. +234…" /></label>
        <label>WhatsApp number<input maxLength={40} disabled={!canEdit} value={form.whatsapp} onChange={e => update('whatsapp', e.target.value)} placeholder="Include country code" /></label>
        <label>Business category<input maxLength={100} disabled={!canEdit} value={form.category} onChange={e => update('category', e.target.value)} placeholder="e.g. Wigs and extensions" /></label>
        <label>Instagram username or link<input maxLength={120} disabled={!canEdit} value={form.instagram} onChange={e => update('instagram', e.target.value)} placeholder="@yourbusiness" /></label>
        <label>Business location<input maxLength={180} disabled={!canEdit} value={form.location} onChange={e => update('location', e.target.value)} placeholder="City, state or service area" /></label>
      </div>
      {canEdit && <div className="vendor-form-actions"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save business information'}</button></div>}
      {!canEdit && <p className="muted small-note">Only workspace owners and managers can edit business information.</p>}
    </form>
    <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Online payments</h2><p className="muted">Connect the business's own Paystack account. Secret keys are encrypted before storage and never shown again.</p></div><span className="vendor-readonly">{paymentConfigured ? 'Configured' : 'Not configured'}</span></div>{paymentError && <div className="vendor-alert">{paymentError}</div>}{paymentMessage && <div className="vendor-notice">{paymentMessage}</div>}{isOwner ? <form className="vendor-form-grid" onSubmit={savePaymentSettings}><label>Paystack mode<select value={paymentMode} onChange={e=>setPaymentMode(e.target.value as 'test'|'live')}><option value="test">Test mode</option><option value="live">Live mode</option></select></label><label>Paystack secret key<input required value={paymentKey} onChange={e=>setPaymentKey(e.target.value)} placeholder={paymentMode==='test'?'sk_test_…':'sk_live_…'} autoComplete="off" /></label><label>Webhook signing secret (recommended)<input value={webhookSecret} onChange={e=>setWebhookSecret(e.target.value)} placeholder="whsec_…" autoComplete="off" /></label><div className="vendor-form-actions"><button className="btn" disabled={paymentBusy || !paymentKey}>{paymentBusy ? 'Saving…' : 'Save Paystack settings'}</button></div></form> : <p className="muted">Only the workspace owner can connect or change payment credentials.</p>}<p className="muted small-note">Use test keys until the integration has been tested. Configure the webhook URL as <code>/api/storefront/payment/paystack/webhook</code> on your Paystack dashboard.</p></section>
    <section className="vendor-panel"><h2>Account and storefront status</h2><div className="vendor-profile-grid"><div><label>Vendor status</label><p>{workspace.status.replace('_', ' ')}</p></div><div><label>Workspace role</label><p>{membership?.member_role || 'Member'}</p></div><div><label>Storefront</label><p>Not yet activated</p></div></div></section>
  </>;
}
