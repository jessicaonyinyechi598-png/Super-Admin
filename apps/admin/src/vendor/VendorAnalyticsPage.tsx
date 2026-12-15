import { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { VendorMembership } from './VendorGate';

type Analytics = {
  period_days: number;
  summary: { orders_count: number; revenue_minor: number; awaiting_payment_count: number; completed_orders: number; cancelled_orders: number; customers_count: number; repeat_customers: number; currency: string };
  channels: Array<{ channel: string; orders_count: number; revenue_minor: number | null }>;
  daily: Array<{ day: string; orders_count: number; revenue_minor: number | null }>;
  top_products: Array<{ product_name: string; units_sold: number; revenue_minor: number }>;
  definitions: { revenue: string; date_basis: string; customer_counts: string };
};
interface VendorContext { vendorId: string; membership: VendorMembership | undefined }
const money = (minor: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(minor / 100);

export function VendorAnalyticsPage() {
  const { vendorId } = useOutletContext<VendorContext>();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    fetch(`/api/vendor/analytics?days=${days}`, { credentials: 'include', headers: { 'X-Vendor-ID': vendorId } })
      .then(async response => { const payload = await response.json(); if (!response.ok) throw new Error(payload.error || 'Could not load analytics'); return payload as Analytics; })
      .then(payload => { if (active) setData(payload); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'Could not load analytics'); })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [vendorId, days]);
  const maxOrders = useMemo(() => Math.max(1, ...(data?.daily.map(row => row.orders_count) ?? [])), [data]);
  const currency = data?.summary.currency || 'NGN';
  return <>
    <div className="vendor-page-heading"><div><p className="vendor-eyebrow">BUSINESS PERFORMANCE</p><h1>Analytics</h1><p className="muted">Understand orders, collected revenue and product performance from your recorded sales.</p></div><label className="vendor-analytics-period">Period<select value={days} onChange={event => setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label></div>
    {error && <div className="vendor-alert">{error}</div>}
    {loading && <section className="vendor-panel">Loading business analytics…</section>}
    {!loading && data && <>
      <div className="vendor-stats vendor-analytics-stats">
        <article><span>Collected revenue</span><strong>{money(data.summary.revenue_minor, currency)}</strong><small>Paid and offline orders; cancelled orders excluded</small></article>
        <article><span>Orders received</span><strong>{data.summary.orders_count}</strong><small>All channels in this period</small></article>
        <article><span>Completed orders</span><strong>{data.summary.completed_orders}</strong><small>Marked completed and paid/offline</small></article>
        <article><span>Customers</span><strong>{data.summary.customers_count}</strong><small>{data.summary.repeat_customers} repeat customers</small></article>
      </div>
      <section className="vendor-panel"><div className="vendor-panel-heading"><div><h2>Orders by day</h2><p className="muted">Daily order count, based on order creation date.</p></div></div>
        {data.daily.length ? <div className="vendor-analytics-bars">{data.daily.map(row => <div className="vendor-analytics-bar-item" key={row.day} title={`${row.day}: ${row.orders_count} orders`}><strong>{row.orders_count}</strong><div className="vendor-analytics-bar-track"><span style={{ height: `${Math.max(4, row.orders_count / maxOrders * 100)}%` }} /></div><small>{row.day.slice(5)}</small></div>)}</div> : <p className="muted">No orders recorded during this period.</p>}
      </section>
      <div className="vendor-analytics-grid">
        <section className="vendor-panel"><h2>Ordering channels</h2><p className="muted">Revenue reflects paid/offline orders only.</p>{data.channels.length ? data.channels.map(channel => <div className="vendor-analytics-row" key={channel.channel}><div><strong>{channel.channel === 'web' ? 'Website' : 'WhatsApp'}</strong><small>{channel.orders_count} orders</small></div><strong>{money(channel.revenue_minor || 0, currency)}</strong></div>) : <p className="muted">No channel activity yet.</p>}</section>
        <section className="vendor-panel"><h2>Top-selling products</h2><p className="muted">Ranked by units in paid/offline orders.</p>{data.top_products.length ? data.top_products.map((product, index) => <div className="vendor-analytics-row" key={`${product.product_name}-${index}`}><div><strong>{product.product_name}</strong><small>{product.units_sold} units</small></div><strong>{money(product.revenue_minor, currency)}</strong></div>) : <p className="muted">No paid product sales yet.</p>}</section>
      </div>
      <section className="vendor-panel"><h2>Order follow-up</h2><div className="vendor-analytics-followup"><div><strong>{data.summary.awaiting_payment_count}</strong><span>Awaiting payment</span></div><div><strong>{data.summary.cancelled_orders}</strong><span>Cancelled orders</span></div></div><p className="muted small-note">{data.definitions.revenue} {data.definitions.date_basis}</p></section>
    </>}
  </>;
}
