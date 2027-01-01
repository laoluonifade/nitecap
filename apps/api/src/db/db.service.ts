import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool, types, type PoolClient, type QueryResultRow } from 'pg';
import { log } from '../common/log';
import { Problem } from '../common/problem';
import { seedAdminFromEnv } from '../admin/auth';

// DATE columns come back as 'YYYY-MM-DD' strings, not Dates shifted into the server's timezone
types.setTypeParser(1082, (value: string) => value);

/**
 * Tables are created on startup (idempotent), so a fresh Render Postgres needs no manual step.
 * Amounts are kobo integers, like everywhere else in the API.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  reference        TEXT PRIMARY KEY,
  payment_status   TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid')),
  status           TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'out_for_delivery', 'delivered', 'cancelled')),
  customer_name    TEXT NOT NULL,
  customer_email   TEXT NOT NULL,
  customer_phone   TEXT NOT NULL,
  items            JSONB NOT NULL,
  cans             INTEGER NOT NULL,
  fulfilment_id    TEXT NOT NULL,
  fulfilment_label TEXT NOT NULL,
  delivery_fee     INTEGER NOT NULL,
  address          TEXT NOT NULL,
  notes            TEXT NOT NULL DEFAULT '',
  schedule_label   TEXT,
  amount           INTEGER NOT NULL,
  charged_amount   INTEGER,
  created_at       TIMESTAMPTZ NOT NULL,
  paid_at          TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS orders_paid_created ON orders (payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status ON orders (status);

-- sales logged by hand (in person, WhatsApp, Instagram, ...) sit next to website orders
ALTER TABLE orders ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'website';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_date DATE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_by TEXT;
CREATE INDEX IF NOT EXISTS orders_channel ON orders (channel);

CREATE TABLE IF NOT EXISTS attachments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_reference TEXT NOT NULL REFERENCES orders (reference) ON DELETE CASCADE,
  filename        TEXT NOT NULL,
  content_type    TEXT NOT NULL,
  size            INTEGER NOT NULL,
  data            BYTEA NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attachments_order ON attachments (order_reference);
`;

/** Postgres access. Optional: without DATABASE_URL checkout still works, the dashboard says it isn't set up. */
@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private pool: Pool | null = null;

  get enabled(): boolean {
    return this.pool !== null;
  }

  async onModuleInit(): Promise<void> {
    const url = process.env.DATABASE_URL;
    if (!url) {
      log('database: DATABASE_URL not set, orders are not stored and the admin dashboard is off');
      return;
    }
    // A self-hosted database (e.g. on Hetzner) uses its own certificate: DATABASE_CA_CERT pins it,
    // so the connection is encrypted AND the server is verified. Leave sslmode out of the URL then.
    // Render's internal URL needs neither.
    // tolerate a value pasted with its .env quotes, and with \n written out instead of real newlines
    const ca = process.env.DATABASE_CA_CERT?.trim().replace(/^(["'])([\s\S]*)\1$/, '$2').replace(/\\n/g, '\n').trim();
    this.pool = new Pool({
      connectionString: url, max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000,
      ...(ca ? { ssl: { ca, rejectUnauthorized: true } } : {}),
    });
    this.pool.on('error', () => log('database: idle client error'));
    await this.prepare();
  }

  /**
   * Create tables and seed the admin. If the database is unreachable at boot (e.g. the remote
   * server is restarting) the API still starts, so checkout keeps working, and this retries.
   */
  private retry?: NodeJS.Timeout;
  private async prepare(attempt = 1): Promise<void> {
    try {
      await this.pool!.query(SCHEMA);
      await seedAdminFromEnv(this);
      log('database: ready');
    } catch (error) {
      const wait = Math.min(60, 5 * attempt);
      log(`database: not reachable yet (${(error as Error).message.slice(0, 100)}), retrying in ${wait}s`);
      this.retry = setTimeout(() => void this.prepare(attempt + 1), wait * 1000);
      this.retry.unref();
    }
  }

  async onModuleDestroy(): Promise<void> {
    clearTimeout(this.retry);
    await this.pool?.end();
    this.pool = null;
  }

  async query<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []): Promise<T[]> {
    if (!this.pool) throw new Problem('The order database is not set up yet.', 503);
    const result = await this.pool.query<T>(text, params);
    return result.rows;
  }

  /** Run several statements as one unit: all of them are saved, or none. */
  async transaction<R>(work: (query: <T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]) => Promise<T[]>) => Promise<R>): Promise<R> {
    if (!this.pool) throw new Problem('The order database is not set up yet.', 503);
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(async (text, params = []) => (await client.query(text, params)).rows);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
}
