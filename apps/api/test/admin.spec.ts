/**
 * Admin dashboard + order storage against a real Postgres.
 * Uses TEST_DATABASE_URL (default: local postgres, database nitecap_test). Skipped when unreachable.
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { Client } from 'pg';
import request from 'supertest';
import { upsertAdmin } from '../src/admin/auth';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/app.setup';
import { Problem } from '../src/common/problem';
import { Dict, dumps, parseJson } from '../src/common/py';
import { DbService } from '../src/db/db.service';
import { PaystackService } from '../src/paystack/paystack.service';

const DB_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost:5432/nitecap_test';
const ENV = {
  SITE_URL: 'https://nitecapcocktail.com', PAYSTACK_SECRET_KEY: 'sk_test_fixture',
  CHECKOUT_ENABLED: 'true', ADMIN_TOKEN: 't'.repeat(48), ORDER_SIGNING_KEY: 's'.repeat(48),
  FULFILMENT_OPTIONS: '[{"id":"lagos-island","label":"Lagos Island — ₦5,000","fee_naira":5000,"requires_address":true}]',
  DATABASE_URL: DB_URL, ADMIN_USERNAME: 'Owner', ADMIN_PASSWORD: 'correct horse battery',
};
const clone = <T>(value: T): T => parseJson(dumps(value)) as T;

class FakePaystack {
  ledger: Record<string, Dict> = {};
  async request(path: string, payload?: Dict, missingOk = false): Promise<Dict | null> {
    if (path === '/transaction/initialize') {
      const ref = payload!.reference as string;
      this.ledger[ref] = { ...clone(payload!), status: 'pending' };
      return { status: true, data: { reference: ref, access_code: 'fixture_access' } };
    }
    if (path.startsWith('/transaction/verify/')) {
      const value = this.ledger[path.split('/').pop()!];
      if (value === undefined && !missingOk) throw new Problem('Not found', 404);
      return value ? { status: true, data: value } : null;
    }
    throw new Error('unexpected path ' + path);
  }
}

async function reachable(): Promise<boolean> {
  const c = new Client({ connectionString: DB_URL });
  try { await c.connect(); await c.query('DROP TABLE IF EXISTS orders, admins'); return true; } catch { return false; } finally { await c.end().catch(() => {}); }
}

describe('admin dashboard (Postgres)', () => {
  let app: INestApplication;
  let server: Server;
  let db: DbService;
  let available = false;
  let token = '';
  const fake = new FakePaystack();
  const saved = { ...process.env };
  let n = 0;

  beforeAll(async () => {
    available = await reachable();
    if (!available) return;
    Object.assign(process.env, ENV);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaystackService).useValue(fake).compile();
    app = moduleRef.createNestApplication(createAdapter(), { bodyParser: false, logger: false });
    configureApp(app);
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await app.init();
    server = app.getHttpServer();
    db = app.get(DbService);
  });
  afterAll(async () => { await app?.close(); process.env = saved; jest.restoreAllMocks(); });

  const it_ = (name: string, fn: () => Promise<void>) => it(name, async () => { if (available) await fn(); else console.warn(`skipped (no Postgres at ${DB_URL}): ${name}`); });
  const post = (path: string, body: unknown, auth = true) => {
    const r = request(server).post(path).set('Content-Type', 'application/json');
    if (auth) r.set('Authorization', 'Bearer ' + token);
    return r.send(JSON.stringify(body));
  };
  const get = (path: string) => request(server).get(path).set('Authorization', 'Bearer ' + token);
  const checkout = async (items: Dict[]) => {
    const res = await post('/api/orders', {
      request_id: `fixture-order-${++n}-1234567890`, items, age_confirmed: true,
      customer: { name: `Customer ${n}`, email: `buyer${n}@example.com`, phone: '+2348000000000' },
      fulfilment_id: 'lagos-island', address: '12 Admiralty Way, Lekki', notes: '',
    }, false);
    expect(res.status).toBe(200);
    return res.body.reference as string;
  };
  // Paystack adds the customer's processing fee on top of the requested amount
  const pay = (ref: string) => {
    const requested = fake.ledger[ref].amount as number;
    Object.assign(fake.ledger[ref], { status: 'success', requested_amount: requested, amount: requested + 48750, paid_at: '2026-12-20T18:30:00.000Z' });
  };

  it_('seeds the admin from env and signs in', async () => {
    expect((await post('/api/admin/login', { username: 'owner', password: 'wrong password here' }, false)).status).toBe(401);
    const res = await post('/api/admin/login', { username: ' OWNER ', password: 'correct horse battery' }, false);
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('owner');
    token = res.body.token;
    expect((await get('/api/admin/me')).body).toEqual({ username: 'owner' });
    expect((await request(server).get('/api/admin/stats')).status).toBe(401);
    expect((await request(server).get('/api/admin/stats').set('Authorization', 'Bearer ' + token.slice(0, -2) + 'xx')).status).toBe(401);
  });

  it_('accepts an email address as the username', async () => {
    expect(await upsertAdmin(db, 'Hello.There+ops@Example.com', 'another long passphrase')).toBe('created');
    const res = await post('/api/admin/login', { username: ' hello.there+ops@example.com ', password: 'another long passphrase' }, false);
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('hello.there+ops@example.com');
    await db.query("DELETE FROM admins WHERE username = 'hello.there+ops@example.com'");
  });

  it_('stores a checkout as unpaid, then paid once Paystack confirms', async () => {
    const ref = await checkout([{ id: 'date-night', quantity: 1 }, { id: 'mojito-mood', quantity: 2 }]);
    expect((await get('/api/admin/orders?status=unpaid')).body.orders.map((o: Dict) => o.reference)).toContain(ref);
    expect((await get('/api/admin/orders')).body.total).toBe(0);

    pay(ref);
    expect((await post('/api/verify', { reference: ref }, false)).body.status).toBe('paid');
    const { body } = await get('/api/admin/orders');
    expect(body.total).toBe(1);
    const order = body.orders[0];
    expect(order).toMatchObject({
      reference: ref, payment_status: 'paid', status: 'new', cans: 6, // 4 in the bundle + 2 singles
      amount: 2400000 + 2 * 600000 + 500000, charged_amount: 2400000 + 2 * 600000 + 500000 + 48750,
      fulfilment: { id: 'lagos-island', fee: 500000 }, customer: { name: expect.stringMatching(/^Customer/) },
    });
    expect(order.paid_at).toBe('2026-12-20T18:30:00.000Z');
    expect((await get(`/api/admin/orders/${ref}`)).body.reference).toBe(ref);
  });

  it_('stores payments that arrive by webhook', async () => {
    const ref = await checkout([{ id: 'strawberry-bliss', quantity: 3 }]);
    pay(ref);
    const body = JSON.stringify({ event: 'charge.success', data: { reference: ref } });
    const sig = createHmac('sha512', 'sk_test_fixture').update(body).digest('hex');
    const res = await request(server).post('/api/paystack/webhook')
      .set('Content-Type', 'application/json').set('x-paystack-signature', sig).send(body);
    expect(res.status).toBe(200);
    expect((await get(`/api/admin/orders/${ref}`)).body.payment_status).toBe('paid');
  });

  it_('reports stats', async () => {
    const { body } = await get('/api/admin/stats?range=7d');
    expect(body.totals.orders).toBe(2);
    expect(body.totals.cans).toBe(6 + 3);
    expect(body.totals.revenue).toBe(4100000 + 2000000);
    expect(body.totals.average).toBe(3050000);
    expect(body.series.points).toHaveLength(7);
    expect(body.series.points.at(-1).orders).toBe(2);
    expect(body.products[0]).toMatchObject({ id: 'strawberry-bliss', quantity: 3 });
    expect(body.zones).toEqual([{ label: 'Lagos Island — ₦5,000', orders: 2 }]);
    expect(body.to_deliver).toBe(2);
    expect((await get('/api/admin/stats?range=all')).body.series.unit).toBe('month');
    expect((await get('/api/admin/stats?range=1y')).status).toBe(400);
  });

  it_('moves orders through statuses; cancelled orders leave revenue', async () => {
    const { body } = await get('/api/admin/orders');
    const ref = body.orders[0].reference;
    expect((await post(`/api/admin/orders/${ref}/status`, { status: 'out_for_delivery' })).body.status).toBe('out_for_delivery');
    expect((await post(`/api/admin/orders/${ref}/status`, { status: 'shipped' })).status).toBe(400);
    expect((await get('/api/admin/orders?status=out_for_delivery')).body.total).toBe(1);
    await post(`/api/admin/orders/${ref}/status`, { status: 'cancelled' });
    const stats = (await get('/api/admin/stats?range=30d')).body;
    expect(stats.totals.orders).toBe(1);
    expect(stats.statuses).toMatchObject({ cancelled: 1, new: 1 });
    // unpaid orders can't be moved
    const unpaid = await checkout([{ id: 'long-nite', quantity: 1 }]);
    expect((await post(`/api/admin/orders/${unpaid}/status`, { status: 'delivered' })).status).toBe(404);
  });

  it_('searches orders', async () => {
    expect((await get('/api/admin/orders?q=buyer2%40example')).body.total).toBe(1);
    expect((await get('/api/admin/orders?q=nobody')).body.total).toBe(0);
    expect((await get('/api/admin/orders?q=%25')).body.total).toBe(0); // % is literal, not a wildcard
  });

  it_('changing the password signs old sessions out', async () => {
    await upsertAdmin(db, 'owner', 'a brand new passphrase');
    expect((await get('/api/admin/me')).status).toBe(401);
    token = (await post('/api/admin/login', { username: 'owner', password: 'a brand new passphrase' }, false)).body.token;
    expect((await get('/api/admin/me')).status).toBe(200);
  });

  it_('locks out repeated wrong passwords', async () => {
    for (let i = 0; i < 5; i++) expect((await post('/api/admin/login', { username: 'owner', password: 'nope nope nope' }, false)).status).toBe(401);
    expect((await post('/api/admin/login', { username: 'owner', password: 'a brand new passphrase' }, false)).status).toBe(429);
  });
});
