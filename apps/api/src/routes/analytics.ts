import { Hono } from 'hono';
import type { HonoEnv } from '../env';
import { requireVendor } from '../middleware';
import { requireFeature } from '../feature-gate';

export const vendorAnalyticsRoute = new Hono<HonoEnv>();
vendorAnalyticsRoute.use('*', requireVendor(), requireFeature('analytics.basic'));

vendorAnalyticsRoute.get('/', async (c) => {
  const db = c.env.DB!;
  const vendorId = c.get('vendor').vendorId;
  const requestedDays = Number(c.req.query('days') ?? '30');
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  // Revenue is based only on orders whose payment state is paid or offline.
  // Refunded and cancelled orders are excluded; pending/failed payments are not sales.
  const summary = await db.prepare(`SELECT
      COUNT(*) AS orders_count,
      SUM(CASE WHEN payment_status IN ('paid','offline') AND order_status <> 'cancelled' THEN total_minor ELSE 0 END) AS revenue_minor,
      SUM(CASE WHEN payment_status IN ('pending','failed') AND order_status <> 'cancelled' THEN 1 ELSE 0 END) AS awaiting_payment_count,
      SUM(CASE WHEN order_status='completed' AND payment_status IN ('paid','offline') THEN 1 ELSE 0 END) AS completed_orders,
      SUM(CASE WHEN order_status='cancelled' THEN 1 ELSE 0 END) AS cancelled_orders,
      COUNT(DISTINCT customer_id) AS customers_count,
      MAX(currency) AS currency
    FROM orders WHERE vendor_id=?1 AND created_at>=?2`).bind(vendorId, since).first<Record<string, number | string | null>>();

  const channels = await db.prepare(`SELECT ordering_channel AS channel, COUNT(*) AS orders_count,
      SUM(CASE WHEN payment_status IN ('paid','offline') AND order_status <> 'cancelled' THEN total_minor ELSE 0 END) AS revenue_minor
    FROM orders WHERE vendor_id=?1 AND created_at>=?2 GROUP BY ordering_channel ORDER BY ordering_channel`)
    .bind(vendorId, since).all<{ channel: string; orders_count: number; revenue_minor: number | null }>();

  const daily = await db.prepare(`SELECT substr(created_at,1,10) AS day, COUNT(*) AS orders_count,
      SUM(CASE WHEN payment_status IN ('paid','offline') AND order_status <> 'cancelled' THEN total_minor ELSE 0 END) AS revenue_minor
    FROM orders WHERE vendor_id=?1 AND created_at>=?2 GROUP BY substr(created_at,1,10) ORDER BY day ASC`)
    .bind(vendorId, since).all<{ day: string; orders_count: number; revenue_minor: number | null }>();

  const topProducts = await db.prepare(`SELECT oi.product_name, SUM(oi.quantity) AS units_sold,
      SUM(oi.line_total_minor) AS revenue_minor
    FROM order_items oi INNER JOIN orders o ON o.id=oi.order_id AND o.vendor_id=oi.vendor_id
    WHERE oi.vendor_id=?1 AND o.created_at>=?2 AND o.payment_status IN ('paid','offline') AND o.order_status<>'cancelled'
    GROUP BY oi.product_name ORDER BY units_sold DESC, revenue_minor DESC LIMIT 5`)
    .bind(vendorId, since).all<{ product_name: string; units_sold: number; revenue_minor: number }>();

  const repeat = await db.prepare(`SELECT COUNT(*) AS repeat_customers FROM (
      SELECT customer_id FROM orders WHERE vendor_id=?1 AND created_at>=?2 AND customer_id IS NOT NULL
      GROUP BY customer_id HAVING COUNT(*) > 1
    )`).bind(vendorId, since).first<{ repeat_customers: number }>();

  return c.json({
    period_days: days,
    since,
    summary: {
      orders_count: Number(summary?.orders_count ?? 0),
      revenue_minor: Number(summary?.revenue_minor ?? 0),
      awaiting_payment_count: Number(summary?.awaiting_payment_count ?? 0),
      completed_orders: Number(summary?.completed_orders ?? 0),
      cancelled_orders: Number(summary?.cancelled_orders ?? 0),
      customers_count: Number(summary?.customers_count ?? 0),
      repeat_customers: Number(repeat?.repeat_customers ?? 0),
      currency: String(summary?.currency ?? 'NGN'),
    },
    channels: channels.results ?? [],
    daily: daily.results ?? [],
    top_products: topProducts.results ?? [],
    definitions: {
      revenue: 'Sum of paid and offline orders, excluding cancelled orders. Amounts use the order currency minor unit.',
      date_basis: 'Orders are grouped by order creation date, not payment settlement date.',
      customer_counts: 'Customers are counted by vendor-specific customer record; guest orders without a customer record are not included.',
    },
  });
});
