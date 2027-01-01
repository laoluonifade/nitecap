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
  try { await c.connect(); await c.query('DROP TABLE IF EXISTS attachments, orders, admins'); return true; } catch { return false; } finally { await c.end().catch(() => {}); }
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

  // ---------- sales logged by hand ----------
  const lagosDay = (days = 0) => new Date(Date.now() + 3600_000 + days * 86400_000).toISOString().slice(0, 10);
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
  const sale = (extra: Dict = {}) => ({
    channel: 'in_person', sale_date: lagosDay(-3), items: [{ id: 'long-nite', quantity: 2 }, { id: 'gift-box', quantity: 1 }],
    total_naira: 40000, customer_name: 'Ada (walk-in)', customer_phone: '0803 000 1111', notes: 'Paid by transfer', ...extra,
  });

  it_('logs a back-dated in-person sale with a receipt', async () => {
    const res = await post('/api/admin/orders', sale({ attachments: [{ name: 'receipt.pdf', data: PDF.toString('base64') }] }));
    expect(res.status).toBe(201);
    const o = res.body;
    expect(o.reference).toMatch(/^MN-[a-f0-9]{32}$/);
    expect(o).toMatchObject({ payment_status: 'paid', status: 'delivered', channel: 'in_person', amount: 4000000, cans: 8, created_by: 'owner', delivery_date: null });
    expect(o.created_at.slice(0, 10)).toBe(lagosDay(-3));
    expect(o.items).toEqual([
      { id: 'long-nite', name: 'Long Nite', quantity: 2, unit_price: 600000 },
      { id: 'gift-box', name: 'Gift Box', quantity: 1, unit_price: 3000000 },
    ]);
    expect(o.attachments).toEqual([{ id: expect.any(String), name: 'receipt.pdf', type: 'application/pdf', size: PDF.length }]);

    const file = await get(`/api/admin/attachments/${o.attachments[0].id}`).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(Buffer.compare(file.body as Buffer, PDF)).toBe(0);
    expect((await request(server).get(`/api/admin/attachments/${o.attachments[0].id}`)).status).toBe(401);

    const list = (await get('/api/admin/orders?status=all&channel=in_person')).body;
    expect(list.orders.map((x: Dict) => x.reference)).toEqual([o.reference]);
    const stats = (await get('/api/admin/stats?range=30d')).body;
    expect(stats.channels).toContainEqual({ channel: 'in_person', orders: 1, revenue: 4000000 });
    expect(stats.zones.every((z: Dict) => z.label !== '')).toBe(true);
  });

  it_('refuses future sale dates but allows future delivery dates', async () => {
    const future = await post('/api/admin/orders', sale({ sale_date: lagosDay(1) }));
    expect(future.status).toBe(400);
    expect(future.body.error).toMatch(/future/);
    const today = await post('/api/admin/orders', sale({ channel: 'chowdeck', sale_date: lagosDay(0), delivery_date: lagosDay(5) }));
    expect(today.status).toBe(201);
    expect(today.body).toMatchObject({ status: 'new', delivery_date: lagosDay(5), channel: 'chowdeck' });
  });

  it_('checks what is being logged', async () => {
    const bad = async (extra: Dict) => (await post('/api/admin/orders', sale(extra))).status;
    expect(await bad({ channel: 'website' })).toBe(400);
    expect(await bad({ items: [] })).toBe(400);
    expect(await bad({ items: [{ id: 'not-a-can', quantity: 1 }] })).toBe(400);
    expect(await bad({ items: [{ id: 'long-nite', quantity: 0 }] })).toBe(400);
    expect(await bad({ total_naira: -5 })).toBe(400);
    expect(await bad({ total_naira: 12.5 })).toBe(400);
    expect(await bad({ sale_date: '2026-02-30' })).toBe(400);
    // an HTML page renamed to .pdf is refused: files are recognised by their contents
    expect(await bad({ attachments: [{ name: 'receipt.pdf', data: Buffer.from('<html><script>alert(1)</script>').toString('base64') }] })).toBe(400);
    expect((await post('/api/admin/orders', sale(), false)).status).toBe(401);
  });

  it_('edits a logged sale, never a website order', async () => {
    const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4850000000049454e44ae426082', 'hex');
    const { body: o } = await post('/api/admin/orders', sale({ sale_date: lagosDay(0), attachments: [
      { name: 'a.pdf', data: PDF.toString('base64') }, { name: 'b.pdf', data: PDF.toString('base64') }] }));
    await post(`/api/admin/orders/${o.reference}/status`, { status: 'out_for_delivery' });
    const keep = o.attachments[0].id;

    // same day: the original time stays; status is untouched; b.pdf dropped, a photo added
    const res = await post(`/api/admin/orders/${o.reference}/edit`, sale({
      channel: 'chowdeck', sale_date: lagosDay(0), items: [{ id: 'mojito-mood', quantity: 5 }], total_naira: 28000,
      customer_name: 'Ada Obi', delivery_date: lagosDay(2), keep_attachments: [keep], attachments: [{ name: 'proof.png', data: PNG.toString('base64') }],
    }));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      reference: o.reference, channel: 'chowdeck', status: 'out_for_delivery', amount: 2800000, cans: 5,
      customer: { name: 'Ada Obi', email: '', phone: '0803 000 1111' }, delivery_date: lagosDay(2),
      created_at: o.created_at, created_by: 'owner', updated_by: 'owner',
    });
    expect(res.body.items).toEqual([{ id: 'mojito-mood', name: 'Mojito Mood', quantity: 5, unit_price: 600000 }]);
    expect(res.body.attachments.map((a: Dict) => a.name)).toEqual(['a.pdf', 'proof.png']);

    // moving it to another day re-dates it
    const moved = await post(`/api/admin/orders/${o.reference}/edit`, sale({ sale_date: lagosDay(-10), keep_attachments: [keep] }));
    expect(moved.body.created_at.slice(0, 10)).toBe(lagosDay(-10));
    expect(moved.body.attachments.map((a: Dict) => a.name)).toEqual(['a.pdf']);

    expect((await post(`/api/admin/orders/${o.reference}/edit`, sale({ sale_date: lagosDay(1) }))).status).toBe(400);
    const six = Array.from({ length: 5 }, (_, i) => ({ name: `${i}.pdf`, data: PDF.toString('base64') }));
    expect((await post(`/api/admin/orders/${o.reference}/edit`, sale({ keep_attachments: [keep], attachments: six }))).status).toBe(400);
    expect((await post(`/api/admin/orders/${o.reference}/edit`, sale({ keep_attachments: ['nope'] }))).status).toBe(400);
    const web = (await get('/api/admin/orders?status=all&channel=website')).body.orders[0].reference;
    expect((await post(`/api/admin/orders/${web}/edit`, sale())).status).toBe(404);
  });

  it_('deletes logged sales, never website orders', async () => {
    const { body: o } = await post('/api/admin/orders', sale({ attachments: [{ name: 'r.pdf', data: PDF.toString('base64') }] }));
    expect((await post(`/api/admin/orders/${o.reference}/delete`, {})).status).toBe(200);
    expect((await get(`/api/admin/orders/${o.reference}`)).status).toBe(404);
    expect((await get(`/api/admin/attachments/${o.attachments[0].id}`)).status).toBe(404);
    const web = (await get('/api/admin/orders?status=all&channel=website')).body.orders[0].reference;
    expect((await post(`/api/admin/orders/${web}/delete`, {})).status).toBe(404);
    expect((await get(`/api/admin/orders/${web}`)).status).toBe(200);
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
