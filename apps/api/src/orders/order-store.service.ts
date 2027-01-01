import { Injectable } from '@nestjs/common';
import { Problem } from '../common/problem';
import { Dict, get } from '../common/py';
import { DbService } from '../db/db.service';
import { CleanOrder, PRODUCTS } from '../checkout/orders';
import { MAX_FILES, type Channel, type ManualSale } from './manual-sale';

export const STATUSES = ['new', 'out_for_delivery', 'delivered', 'cancelled'] as const;
export type Status = (typeof STATUSES)[number];
export const RANGES = { '7d': 7, '30d': 30, '90d': 90, all: 0 } as const;
export type Range = keyof typeof RANGES;
const PAGE_SIZE = 20;
const TZ = 'Africa/Lagos';

const cansPerUnit = new Map(PRODUCTS.map((p) => [p[0], p[5]] as const));

interface OrderRow {
  reference: string; payment_status: string; status: string;
  customer_name: string; customer_email: string; customer_phone: string;
  items: { id: string; name: string; quantity: number; unit_price: number }[];
  cans: number; fulfilment_id: string; fulfilment_label: string; delivery_fee: number;
  address: string; notes: string; schedule_label: string | null;
  amount: number; charged_amount: number | null;
  created_at: Date; paid_at: Date | null; updated_at: Date;
  channel: Channel; delivery_date: string | null; created_by: string | null; updated_by: string | null;
  attachments?: { id: string; name: string; type: string; size: number }[];
}

/** Every order read goes through this, so attachments (names only, never the bytes) come along. */
const SELECT = `
  SELECT orders.*,
         (SELECT coalesce(json_agg(json_build_object('id', a.id, 'name', a.filename, 'type', a.content_type, 'size', a.size)
                                   ORDER BY a.created_at), '[]'::json)
            FROM attachments a WHERE a.order_reference = orders.reference) AS attachments
    FROM orders`;

/** JSON-safe order for the dashboard (dates as ISO strings). */
function present(row: OrderRow): Dict {
  return {
    reference: row.reference, payment_status: row.payment_status, status: row.status,
    customer: { name: row.customer_name, email: row.customer_email, phone: row.customer_phone },
    items: row.items, cans: row.cans,
    fulfilment: { id: row.fulfilment_id, label: row.fulfilment_label, fee: row.delivery_fee },
    address: row.address, notes: row.notes, schedule: row.schedule_label,
    amount: row.amount, charged_amount: row.charged_amount,
    created_at: row.created_at.toISOString(), paid_at: row.paid_at?.toISOString() ?? null,
    updated_at: row.updated_at.toISOString(),
    channel: row.channel, delivery_date: row.delivery_date, created_by: row.created_by, updated_by: row.updated_by,
    attachments: row.attachments ?? [],
  };
}

/** The columns every write shares, from a validated order. */
function columns(reference: string, order: CleanOrder, amount: number, createdAt: Date): unknown[] {
  const cans = order.items.reduce((n, i) => n + i.quantity * (cansPerUnit.get(i.id) ?? 1), 0);
  return [
    reference, order.customer.name, order.customer.email, order.customer.phone,
    JSON.stringify(order.items), cans, order.fulfilment.id, order.fulfilment.label,
    Number(order.fulfilment.fee_naira) * 100, order.address, order.notes,
    order.schedule?.label ?? null, amount, createdAt,
  ];
}
const INSERT = `
  INSERT INTO orders (reference, customer_name, customer_email, customer_phone, items, cans, fulfilment_id,
    fulfilment_label, delivery_fee, address, notes, schedule_label, amount, created_at, payment_status, charged_amount, paid_at)
  VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`;

@Injectable()
export class OrderStore {
  constructor(private readonly db: DbService) {}

  get enabled(): boolean {
    return this.db.enabled;
  }

  /** A checkout was started: keep the order even if they never pay (shows as unpaid). */
  async recordCheckout(reference: string, order: CleanOrder, amount: number, createdAt: Date): Promise<void> {
    if (!this.db.enabled) return;
    await this.db.query(`${INSERT} ON CONFLICT (reference) DO NOTHING`, [...columns(reference, order, amount, createdAt), 'pending', null, null]);
  }

  /**
   * Paystack says a transaction succeeded (verify call, webhook or import). `record` is the signed
   * order from its metadata, so this also fills in orders that were never stored at checkout.
   * A paid order is never moved back to pending.
   */
  async recordPayment(record: Dict, payment: unknown): Promise<void> {
    if (!this.db.enabled) return;
    const paid = get(payment, 'status') === 'success';
    const paidAt = paid ? new Date(String(get(payment, 'paid_at') ?? get(payment, 'paidAt') ?? Date.now())) : null;
    const charged = paid && typeof get(payment, 'amount') === 'number' ? Number(get(payment, 'amount')) : null;
    const createdAt = new Date(Number(record.created_at) * 1000);
    await this.db.query(
      `${INSERT}
       ON CONFLICT (reference) DO UPDATE SET
         payment_status = CASE WHEN orders.payment_status = 'paid' THEN 'paid' ELSE EXCLUDED.payment_status END,
         charged_amount = COALESCE(EXCLUDED.charged_amount, orders.charged_amount),
         paid_at = COALESCE(orders.paid_at, EXCLUDED.paid_at),
         updated_at = CASE WHEN orders.payment_status = EXCLUDED.payment_status THEN orders.updated_at ELSE now() END`,
      [...columns(String(record.reference), record.order as CleanOrder, Number(record.amount), createdAt),
        paid ? 'paid' : 'pending', charged, paidAt && !Number.isNaN(paidAt.getTime()) ? paidAt : null],
    );
  }

  async list(opts: { status: Status | 'unpaid' | 'all'; q: string; page: number; channel?: Channel | 'all' }): Promise<Dict> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (opts.channel && opts.channel !== 'all') { params.push(opts.channel); where.push(`channel = $${params.length}`); }
    if (opts.status === 'unpaid') where.push(`payment_status = 'pending'`);
    else {
      where.push(`payment_status = 'paid'`);
      if (opts.status !== 'all') { params.push(opts.status); where.push(`status = $${params.length}`); }
    }
    if (opts.q) {
      params.push(`%${opts.q.replace(/[\\%_]/g, (c) => '\\' + c)}%`);
      const p = `$${params.length}`;
      where.push(`(reference ILIKE ${p} OR customer_name ILIKE ${p} OR customer_phone ILIKE ${p} OR customer_email ILIKE ${p} OR address ILIKE ${p} OR notes ILIKE ${p})`);
    }
    const clause = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await this.db.query<{ total: number }>(`SELECT count(*)::int AS total FROM orders ${clause}`, params);
    const rows = await this.db.query<OrderRow>(
      `${SELECT} ${clause} ORDER BY created_at DESC LIMIT ${PAGE_SIZE} OFFSET $${params.length + 1}`,
      [...params, (opts.page - 1) * PAGE_SIZE],
    );
    return { orders: rows.map(present), total, page: opts.page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
  }

  async get(reference: string): Promise<Dict> {
    const [row] = await this.db.query<OrderRow>(`${SELECT} WHERE reference = $1`, [reference]);
    if (!row) throw new Problem('Order not found.', 404);
    return present(row);
  }

  async setStatus(reference: string, status: Status): Promise<Dict> {
    const [row] = await this.db.query<{ reference: string }>(
      `UPDATE orders SET status = $2, updated_at = now() WHERE reference = $1 AND payment_status = 'paid' RETURNING reference`,
      [reference, status],
    );
    if (!row) throw new Problem('Only paid orders can change status.', 404);
    return this.get(reference);
  }

  /** A sale logged by hand on the dashboard (in person, WhatsApp, ...). It's paid by definition. */
  async createManual(sale: ManualSale, createdBy: string): Promise<Dict> {
    await this.db.transaction(async (query) => {
      await query(
        `INSERT INTO orders (reference, payment_status, status, customer_name, customer_email, customer_phone, items, cans,
           fulfilment_id, fulfilment_label, delivery_fee, address, notes, schedule_label, amount, charged_amount,
           created_at, paid_at, channel, delivery_date, created_by)
         VALUES ($1, 'paid', $2, $3, '', $4, $5::jsonb, $6, 'manual', '', 0, $7, $8, NULL, $9, NULL, $10, $10, $11, $12, $13)`,
        [sale.reference, sale.status, sale.customer.name, sale.customer.phone, JSON.stringify(sale.items), sale.cans,
          sale.address, sale.notes, sale.amount, sale.createdAt, sale.channel, sale.deliveryDate, createdBy],
      );
      for (const f of sale.files) {
        await query('INSERT INTO attachments (order_reference, filename, content_type, size, data) VALUES ($1, $2, $3, $4, $5)',
          [sale.reference, f.name, f.type, f.data.length, f.data]);
      }
    });
    return this.get(sale.reference);
  }

  /**
   * Correct a logged sale. Status is left alone (it has its own control). If the day of the sale is
   * unchanged the original time is kept. `keep` lists the attachments to keep; the rest are removed.
   */
  async updateManual(reference: string, sale: ManualSale, keep: string[], editor: string): Promise<Dict> {
    await this.db.transaction(async (query) => {
      const [current] = await query<{ created_at: Date; day: string }>(
        `SELECT created_at, to_char(created_at AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS day
           FROM orders WHERE reference = $1 AND channel <> 'website' FOR UPDATE`, [reference]);
      if (!current) throw new Problem('Only sales logged on the dashboard can be edited.', 404);
      const [{ kept }] = await query<{ kept: number }>(
        'SELECT count(*)::int AS kept FROM attachments WHERE order_reference = $1 AND id = ANY($2::uuid[])', [reference, keep]);
      if (kept + sale.files.length > MAX_FILES) throw new Problem(`Attach at most ${MAX_FILES} files.`);
      const createdAt = current.day === sale.saleDate ? current.created_at : sale.createdAt;
      await query(
        `UPDATE orders SET channel = $2, customer_name = $3, customer_phone = $4, items = $5::jsonb, cans = $6, address = $7,
                notes = $8, amount = $9, created_at = $10, paid_at = $10, delivery_date = $11, updated_by = $12, updated_at = now()
          WHERE reference = $1`,
        [reference, sale.channel, sale.customer.name, sale.customer.phone, JSON.stringify(sale.items), sale.cans, sale.address,
          sale.notes, sale.amount, createdAt, sale.deliveryDate, editor],
      );
      await query('DELETE FROM attachments WHERE order_reference = $1 AND NOT (id = ANY($2::uuid[]))', [reference, keep]);
      for (const f of sale.files) {
        await query('INSERT INTO attachments (order_reference, filename, content_type, size, data) VALUES ($1, $2, $3, $4, $5)',
          [reference, f.name, f.type, f.data.length, f.data]);
      }
    });
    return this.get(reference);
  }

  /** Logged sales can be removed (typos happen); website orders can only be cancelled. */
  async deleteManual(reference: string): Promise<void> {
    const rows = await this.db.query(`DELETE FROM orders WHERE reference = $1 AND channel <> 'website' RETURNING reference`, [reference]);
    if (!rows.length) throw new Problem('Only sales logged on the dashboard can be deleted.', 404);
  }

  async attachment(id: string): Promise<{ filename: string; content_type: string; data: Buffer }> {
    const [row] = await this.db.query<{ filename: string; content_type: string; data: Buffer }>(
      'SELECT filename, content_type, data FROM attachments WHERE id = $1', [id]);
    if (!row) throw new Problem('Attachment not found.', 404);
    return row;
  }

  /** Headline numbers, a daily (or monthly, for all time) revenue series, best sellers and delivery areas. */
  async stats(range: Range): Promise<Dict> {
    const days = RANGES[range];
    // paid, not cancelled, in the window
    const live = `payment_status = 'paid' AND status <> 'cancelled'`;
    const inRange = days ? `AND created_at >= now() - make_interval(days => ${days})` : '';
    const prevRange = days ? `AND created_at >= now() - make_interval(days => ${days * 2}) AND created_at < now() - make_interval(days => ${days})` : 'AND false';
    const totals = (extra: string) => this.db.query<{ orders: number; revenue: number; cans: number; delivery: number }>(
      `SELECT count(*)::int AS orders, coalesce(sum(amount), 0)::float8 AS revenue,
              coalesce(sum(cans), 0)::int AS cans, coalesce(sum(delivery_fee), 0)::float8 AS delivery
         FROM orders WHERE ${live} ${extra}`);

    const series = days
      ? this.db.query<{ label: string; revenue: number; orders: number }>(
        `SELECT to_char(d, 'YYYY-MM-DD') AS label, coalesce(sum(o.amount), 0)::float8 AS revenue, count(o.reference)::int AS orders
           FROM generate_series(date_trunc('day', now() AT TIME ZONE '${TZ}') - make_interval(days => ${days - 1}),
                                date_trunc('day', now() AT TIME ZONE '${TZ}'), interval '1 day') AS d
           LEFT JOIN orders o ON o.payment_status = 'paid' AND o.status <> 'cancelled'
                AND date_trunc('day', o.created_at AT TIME ZONE '${TZ}') = d
          GROUP BY d ORDER BY d`)
      : this.db.query<{ label: string; revenue: number; orders: number }>(
        `SELECT to_char(date_trunc('month', created_at AT TIME ZONE '${TZ}'), 'YYYY-MM') AS label,
                coalesce(sum(amount), 0)::float8 AS revenue, count(*)::int AS orders
           FROM orders WHERE ${live} GROUP BY 1 ORDER BY 1`);

    const channels = this.db.query<{ channel: Channel; orders: number; revenue: number }>(
      `SELECT channel, count(*)::int AS orders, coalesce(sum(amount), 0)::float8 AS revenue FROM orders WHERE ${live} ${inRange}
        GROUP BY 1 ORDER BY revenue DESC, orders DESC`);

    const [[now], [prev], points, products, zones, statuses, [unpaid], byChannel] = await Promise.all([
      totals(inRange),
      totals(prevRange),
      series,
      this.db.query<{ id: string; name: string; quantity: number; revenue: number }>(
        `SELECT i->>'id' AS id, max(i->>'name') AS name, sum((i->>'quantity')::int)::int AS quantity,
                sum((i->>'quantity')::int * (i->>'unit_price')::int)::float8 AS revenue
           FROM orders, jsonb_array_elements(items) AS i WHERE ${live} ${inRange}
          GROUP BY 1 ORDER BY quantity DESC, revenue DESC LIMIT 11`),
      this.db.query<{ label: string; orders: number }>(
        `SELECT fulfilment_label AS label, count(*)::int AS orders FROM orders WHERE ${live} ${inRange} AND fulfilment_label <> ''
          GROUP BY 1 ORDER BY 2 DESC`),
      this.db.query<{ status: string; orders: number }>(
        `SELECT status, count(*)::int AS orders FROM orders WHERE payment_status = 'paid' GROUP BY 1`),
      this.db.query<{ orders: number }>(
        `SELECT count(*)::int AS orders FROM orders WHERE payment_status = 'pending'
            AND created_at < now() - interval '1 hour' ${inRange}`),
      channels,
    ]);

    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, statuses.find((r) => r.status === s)?.orders ?? 0]));
    return {
      range,
      totals: { ...now, average: now.orders ? Math.round(now.revenue / now.orders) : 0 },
      previous: days ? { ...prev, average: prev.orders ? Math.round(prev.revenue / prev.orders) : 0 } : null,
      series: { unit: days ? 'day' : 'month', points },
      products, zones, channels: byChannel, statuses: byStatus,
      to_deliver: byStatus.new + byStatus.out_for_delivery,
      unpaid_checkouts: unpaid.orders,
    };
  }
}
