import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { VendorMembership } from './VendorGate';

type Context = { vendorId: string; membership: VendorMembership | undefined };
type Integration = { mode: 'standard' | 'bespoke'; external_origin: string | null; status: string; slug: string; storefront_status: string };

export function VendorStorefrontIntegrationPage() {
  const { vendorId, membership } = useOutletContext<Context>();
  const isOwner = membership?.member_role === 'owner';
  const [integration, setIntegration] = useState<Integration | null>(null);
  const [mode, setMode] = useState<'standard' | 'bespoke'>('standard');
  const [origin, setOrigin] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let live = true;
    fetch('/api/vendor/storefront/integration', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } })
      .then(async response => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not load storefront integration'); return payload.integration as Integration; })
      .then(value => { if (live) { setIntegration(value); setMode(value.mode); setOrigin(value.external_origin || ''); } })
      .catch(reason => live && setError(reason instanceof Error ? reason.message : 'Could not load integration'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [vendorId]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/vendor/storefront/integration', { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Vendor-ID': vendorId }, body: JSON.stringify({ mode, external_origin: origin.trim() || null }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not save integration');
      const refresh = await fetch('/api/vendor/storefront/integration', { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } });
      const data = await refresh.json(); if (!refresh.ok) throw new Error(data.error || 'Saved, but could not reload integration');
      setIntegration(data.integration); setMode(data.integration.mode); setOrigin(data.integration.external_origin || ''); setMessage('Storefront integration settings saved.');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not save integration'); }
    finally { setBusy(false); }
  };

  const slug = integration?.slug || 'your-store-slug';
  const apiOrigin = window.location.origin;
  const base = `${apiOrigin}/api/storefront/${slug}`;
  const example = `// Fetch the same products and business data used by your standard storefront\nconst response = await fetch('${base}');\nconst { storefront, products } = await response.json();\n\n// Create a website order through the shared commerce engine\nconst orderResponse = await fetch('${base}/orders', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({\n    ordering_channel: 'web',\n    customer_name: 'Customer name',\n    customer_phone: '+234…',\n    customer_email: 'customer@example.com',\n    delivery_address: 'Delivery address',\n    items: [{ product_id: 'PRODUCT_ID', quantity: 1 }]\n  })\n});\nconst result = await orderResponse.json();\n\n// For web checkout, POST to result.order's Paystack initialize endpoint\n// using result.payment_token, then redirect to authorization_url.\n// After Paystack returns to your site, verify payment_reference:\n// GET ${apiOrigin}/api/storefront/payment/verify/{reference}`;

  if (loading) return <section className="vendor-panel">Loading storefront integration…</section>;
  return <div className="vendor-page-heading">
    <div><p className="vendor-eyebrow">STOREFRONT</p><h1>Custom website integration</h1><p className="muted">Use a bespoke-designed customer website while keeping your existing products, inventory, customers, orders and vendor workspace connected.</p></div>
    {error && <div className="vendor-alert">{error}</div>}{message && <div className="vendor-notice">{message}</div>}
    <section className="vendor-panel">
      <div className="vendor-panel-heading"><div><h2>Storefront mode</h2><p className="muted">Your standard storefront remains available. A bespoke website uses the same public commerce API.</p></div><span className="vendor-readonly">{integration?.storefront_status || 'Not provisioned'}</span></div>
      <form className="vendor-form-grid" onSubmit={save}>
        <label>Website experience<select disabled={!isOwner} value={mode} onChange={event => setMode(event.target.value as 'standard' | 'bespoke')}><option value="standard">Standard platform storefront</option><option value="bespoke">Bespoke custom website</option></select></label>
        <label>Custom website origin<input disabled={!isOwner || mode === 'standard'} type="url" placeholder="https://www.yourbusiness.com" value={origin} onChange={event => setOrigin(event.target.value)} /></label>
        {isOwner ? <div className="vendor-form-actions"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save storefront integration'}</button></div> : <p className="muted small-note">Only the workspace owner can change the storefront integration.</p>}
      </form>
      <p className="muted small-note">Enter the exact HTTPS origin only (scheme and hostname, no page path). Cross-origin requests from this origin are allowed; other origins are not granted browser access.</p>
    </section>
    <section className="vendor-panel"><h2>Your shared storefront API</h2><div className="vendor-profile-grid"><div><label>Store identifier</label><p>{integration?.slug || 'Not available'}</p></div><div><label>Public catalogue endpoint</label><p><code>{base}</code></p></div><div><label>Order endpoint</label><p><code>{base}/orders</code></p></div><div><label>Payment initialization</label><p><code>{base}/orders/{'{orderId}'}/paystack/initialize</code></p></div></div><p className="muted small-note">These endpoints use the same vendor product catalogue and order records. Payment return verification uses <code>{apiOrigin}/api/storefront/payment/verify/{'{reference}'}</code>. Do not expose Paystack secret keys or use vendor portal endpoints in the public website.</p></section>
    <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Developer handoff example</h2><p className="muted">Give this API pattern to the developer building your custom website.</p></div><button type="button" className="btn btn-secondary" onClick={() => navigator.clipboard?.writeText(example)}>Copy example</button></div><pre className="vendor-code-block"><code>{example}</code></pre></section>
  </div>;
}
