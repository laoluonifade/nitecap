/**
 * Port of test_server.py: the Nest app is exercised over HTTP with Paystack replaced by an
 * in-memory ledger (the same fake the Python tests used).
 */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp, createAdapter } from '../src/app.setup';
import { extract } from '../src/checkout/signing';
import { Problem } from '../src/common/problem';
import { Dict, dumps, parseJson } from '../src/common/py';
import { PaystackService } from '../src/paystack/paystack.service';

const ENV = {
  SITE_URL: 'https://nitecapcocktail.com', PAYSTACK_SECRET_KEY: 'sk_test_fixture',
  CHECKOUT_ENABLED: 'true', ADMIN_TOKEN: 't'.repeat(48), ORDER_SIGNING_KEY: 's'.repeat(48),
  FULFILMENT_OPTIONS: '[{"id":"delivery","label":"Delivery","fee_naira":0,"requires_address":true}]',
};

const clone = <T>(value: T): T => parseJson(dumps(value)) as T;

class FakePaystack {
  ledger: Record<string, Dict> = {};

  async request(path: string, payload?: Dict, missingOk = false): Promise<Dict | null> {
    if (path === '/transaction/initialize') {
      const ref = payload!.reference as string;
      if (ref in this.ledger) throw new Error('duplicate transaction ' + ref);
      this.ledger[ref] = { ...clone(payload!), status: 'pending' };
      return { status: true, data: { reference: ref, access_code: 'fixture_access' } };
    }
    if (path.startsWith('/transaction/verify/')) {
      const value = this.ledger[path.split('/').pop()!];
      if (value === undefined && !missingOk) throw new Problem('Not found', 404);
      return value ? { status: true, data: value } : null;
    }
    if (path.startsWith('/transaction?')) {
      return { status: true, data: Object.values(this.ledger), meta: { pageCount: 2 } };
    }
    throw new Error('unexpected path ' + path);
  }
}

describe('checkout (ported from test_server.py)', () => {
  let app: INestApplication;
  let server: Server;
  const fake = new FakePaystack();
  let savedEnv: NodeJS.ProcessEnv;
  let payload: Dict & { items: Dict[] };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaystackService).useValue(fake).compile();
    app = moduleRef.createNestApplication(createAdapter(), { bodyParser: false, logger: false });
    configureApp(app);
    await app.init();
    server = app.getHttpServer();
  });

  afterAll(async () => { await app.close(); });

  beforeEach(() => {
    savedEnv = { ...process.env };
    Object.assign(process.env, ENV);
    delete process.env.CORS_ORIGINS;
    fake.ledger = {};
    payload = {
      request_id: 'fixture-order-1234567890',
      customer: { name: 'Test Customer', email: 'buyer@example.com', phone: '+2348000000000' },
      items: [{ id: 'mojito-mood', quantity: 2 }], age_confirmed: true,
      fulfilment_id: 'delivery', address: 'Test address in Lagos', notes: '',
    };
  });

  afterEach(() => {
    process.env = savedEnv;
    jest.restoreAllMocks();
  });

  async function call(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<[number, Dict]> {
    let req = body !== undefined
      ? request(server).post(path).set('Content-Type', 'application/json').send(typeof body === 'string' ? body : dumps(body))
      : request(server).get(path);
    for (const [name, value] of Object.entries(headers)) req = req.set(name, value);
    const res = await req;
    return [res.status, JSON.parse(res.text)];
  }

  async function initialize(): Promise<string> {
    const [code, data] = await call('/api/orders', payload);
    expect([code, data]).toEqual([200, expect.anything()]);
    return data.reference as string;
  }

  const sign = (body: string) => createHmac('sha512', 'sk_test_fixture').update(body).digest('hex');

  it('server sets price and free delivery and provider saves order', async () => {
    payload.amount = 1;
    payload.items[0].price = 1;
    const ref = await initialize();
    expect(fake.ledger[ref].amount).toBe(1200000); // 2 cans × ₦6,000
    const record = extract(fake.ledger[ref]) as { order: Dict };
    expect(record.order.address).toBe('Test address in Lagos');
    const fields = (fake.ledger[ref].metadata as { custom_fields: Dict[] }).custom_fields;
    expect(fields.some((f) => f.variable_name === 'cart_items')).toBe(true);
    // The React app uses clean URLs: /order instead of /order.html.
    expect(fake.ledger[ref].callback_url).toBe('https://nitecapcocktail.com/order');
  });

  it('bundles are charged their own price and counted by the cans inside', async () => {
    payload.items = [{ id: 'date-night', quantity: 1 }, { id: 'mojito-mood', quantity: 1 }, { id: 'strawberry-bliss', quantity: 2 }];
    const ref = await initialize();
    expect(fake.ledger[ref].amount).toBe(2400000 + 600000 + 2 * 500000); // bundle + cocktail + 2 mocktails
    const record = extract(fake.ledger[ref]) as { order: { items: Dict[] } };
    expect(record.order.items[0]).toEqual({ id: 'date-night', name: 'Date Night', quantity: 1, unit_price: 2400000 });
    // 100 Girls' Trips is 1,000 cans (allowed); one more can goes over
    payload.items = [{ id: 'girls-trip', quantity: 100 }, { id: 'mojito-mood', quantity: 1 }];
    payload.request_id = 'fixture-order-over-the-limit';
    const [code, data] = await call('/api/orders', payload);
    expect([code, data.error]).toEqual([400, 'For more than 1,000 cans, please contact Nitecap.']);
  });

  it('scheduled delivery is validated, signed and shown on the transaction', async () => {
    const { lagosDate } = await import('../src/checkout/orders');
    const [, catalog] = await call('/api/catalog');
    expect((catalog.schedule as Dict).earliest).toBe(lagosDate(1));

    payload.schedule = { date: lagosDate(3), window: 'evening' };
    const ref = await initialize();
    const record = extract(fake.ledger[ref]) as { order: Dict };
    expect(record.order.schedule).toEqual({ date: lagosDate(3), window: 'evening', label: expect.stringContaining('Evening') });
    const fields = (fake.ledger[ref].metadata as { custom_fields: Dict[] }).custom_fields;
    expect(fields.find((f) => f.variable_name === 'delivery_slot')?.value).toContain('Evening');

    for (const schedule of [
      { date: lagosDate(0), window: 'morning' },        // today: use ASAP instead
      { date: lagosDate(61), window: 'morning' },       // too far ahead
      { date: '2026-02-30', window: 'morning' },        // not a real date
      { date: lagosDate(2), window: 'midnight' },       // unknown window
      'tomorrow',
    ]) {
      const [code] = await call('/api/orders', { ...payload, request_id: 'fixture-order-sched-0000001', schedule });
      expect({ schedule, code }).toEqual({ schedule, code: 400 });
    }
  });

  it('orders without a schedule are as soon as possible and carry no schedule key', async () => {
    const ref = await initialize();
    const record = extract(fake.ledger[ref]) as { order: Dict };
    expect('schedule' in record.order).toBe(false);
    const fields = (fake.ledger[ref].metadata as { custom_fields: Dict[] }).custom_fields;
    expect(fields.find((f) => f.variable_name === 'delivery_slot')?.value).toBe('As soon as possible');
  });

  it('validation rejects invalid orders before provider', async () => {
    const updates: Dict[] = [
      { items: [] }, { items: [{ id: 'mojito-mood', quantity: -1 }] },
      { items: [{ id: 'mojito-mood', quantity: 1.5 }] },
      { items: [{ id: 'unknown', quantity: 1 }] },
      { items: [{ id: 'mojito-mood', quantity: true }] },
      { items: [...payload.items, ...payload.items] }, { age_confirmed: false },
      { address: '' }, { fulfilment_id: 'other' },
    ];
    for (const update of updates) {
      const [code] = await call('/api/orders', { ...payload, ...update });
      expect({ update, code }).toEqual({ update, code: 400 });
    }
    // Python treats 2.0 as a float, not a whole quantity.
    const floatBody = dumps(payload).replace('"quantity": 2', '"quantity": 2.0');
    expect(floatBody).toContain('2.0');
    expect((await call('/api/orders', floatBody))[0]).toBe(400);
    expect(fake.ledger).toEqual({});
  });

  it('repeat checkout never creates a second transaction', async () => {
    const ref = await initialize();
    const [code, data] = await call('/api/orders', payload);
    expect(code).toBe(409);
    expect(data.reference).toBe(ref);
    expect(Object.keys(fake.ledger)).toHaveLength(1);
    fake.ledger[ref].status = 'success';
    expect((await call('/api/orders', payload))[1].status).toBe('paid');
    const changed = clone(payload);
    changed.items[0].quantity = 3;
    expect((await call('/api/orders', changed))[0]).toBe(409);
  });

  it('payment rejects underpayment and wrong currency', async () => {
    const ref = await initialize();
    const original = clone(fake.ledger[ref]);
    for (const change of [{ amount: 1 }, { currency: 'USD' }, { reference: 'other' }]) {
      fake.ledger[ref] = { ...original, ...change };
      const [code] = await call('/api/verify', { reference: ref });
      expect({ change, code }).toEqual({ change, code: 409 });
    }
  });

  it('customer processing fee must match provider requested amount', async () => {
    const ref = await initialize();
    Object.assign(fake.ledger[ref], { status: 'success', requested_amount: 1200000, amount: 1235354 });
    const [code, result] = await call('/api/verify', { reference: ref });
    expect(code).toBe(200);
    expect(result.amount).toBe(1200000);
    expect(result.charged_amount).toBe(1235354);
    fake.ledger[ref].requested_amount = 1;
    expect((await call('/api/verify', { reference: ref }))[0]).toBe(409);
  });

  it('tampered order metadata is rejected', async () => {
    const ref = await initialize();
    (fake.ledger[ref].metadata as any).nitecap_order.order.address = 'Attacker address';
    expect((await call('/api/verify', { reference: ref }))[0]).toBe(409);
  });

  it('unsigned webhook is rejected', async () => {
    const ref = await initialize();
    expect((await call('/api/paystack/webhook', { event: 'charge.success', data: fake.ledger[ref] }))[0]).toBe(401);
  });

  it('duplicate webhooks do not create orders and verify reads Paystack', async () => {
    const ref = await initialize();
    fake.ledger[ref].status = 'success';
    const body = dumps({ event: 'charge.success', data: fake.ledger[ref] });
    for (let i = 0; i < 2; i++) {
      expect((await call('/api/paystack/webhook', body, { 'x-paystack-signature': sign(body) }))[0]).toBe(200);
    }
    const [, result] = await call('/api/verify', { reference: ref });
    expect(result.status).toBe('paid');
    expect(result).not.toHaveProperty('customer');
    expect(Object.keys(fake.ledger)).toHaveLength(1);
    // No local database/cache is required to recover the order.
    expect((extract(fake.ledger[ref]) as any).order.items[0].quantity).toBe(2);
  });

  it('fee-inclusive webhook can be acknowledged without requested amount', async () => {
    const ref = await initialize();
    const data = { ...clone(fake.ledger[ref]), status: 'success', amount: 1235354 };
    const body = dumps({ event: 'charge.success', data });
    expect((await call('/api/paystack/webhook', body, { 'x-paystack-signature': sign(body) }))[0]).toBe(200);
    // A webhook alone never alters the provider's pending state.
    expect((await call('/api/verify', { reference: ref }))[1].status).toBe('pending');
  });

  it('browser cannot override pending provider status', async () => {
    const ref = await initialize();
    expect((await call('/api/verify', { reference: ref, status: 'success' }))[1].status).toBe('pending');
  });

  it('admin requires token and paginates private orders', async () => {
    await initialize();
    expect((await call('/api/admin/orders'))[0]).toBe(401);
    const [code, result] = await call('/api/admin/orders', undefined, { Authorization: 'Bearer ' + 't'.repeat(48) });
    expect(code).toBe(200);
    expect(result.has_more).toBe(true);
    expect((result.orders as any)[0].payload.customer.email).toBe('buyer@example.com');
  });

  it('disabled checkout and untrusted origin', async () => {
    process.env.CHECKOUT_ENABLED = 'false';
    expect((await call('/api/orders', payload))[0]).toBe(503);
    process.env.CHECKOUT_ENABLED = 'true';
    expect((await call('/api/orders', payload, { Origin: 'https://other.example' }))[0]).toBe(403);
  });

  it('missing provider reference with punctuation allows initialization', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"status":false,"message":"Transaction reference not found."}', { status: 403 }));
    const out = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await expect(new PaystackService().request('/transaction/verify/test', undefined, true)).resolves.toBeNull();
    expect(out.mock.calls.join('')).not.toContain('sk_test_fixture');
  });

  it('provider auth failure does not look like missing order', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"status":false,"message":"Invalid key"}', { status: 401 }));
    const out = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await expect(new PaystackService().request('/transaction/verify/test', undefined, true))
      .rejects.toMatchObject({ status: 502 });
    expect(out.mock.calls.join('')).toContain('Paystack request rejected: HTTP 401 on verification');
    expect(out.mock.calls.join('')).not.toContain('sk_test_fixture');
  });

  it('static storefront CORS preflight is restricted', async () => {
    for (const [origin, expected] of [['https://nitecapcocktail.com', 200], ['https://attacker.example', 403]] as const) {
      const res = await request(server).options('/api/orders').set('Origin', origin);
      expect(res.status).toBe(expected);
      expect(res.headers['access-control-allow-origin']).toBe(expected === 200 ? origin : undefined);
    }
  });

  it('server does not expose secrets or source', async () => {
    for (const path of ['/../server.py', '/.env', '/data/orders.sqlite3']) {
      expect((await call(path))[0]).toBe(404);
    }
  });
});

describe('HTTP edge behaviour kept from server.py', () => {
  let app: INestApplication;
  let server: Server;
  let savedEnv: NodeJS.ProcessEnv;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PaystackService).useValue(new FakePaystack()).compile();
    app = moduleRef.createNestApplication(createAdapter(), { bodyParser: false, logger: false });
    configureApp(app);
    await app.init();
    server = app.getHttpServer();
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => { savedEnv = { ...process.env }; Object.assign(process.env, ENV); delete process.env.CORS_ORIGINS; });
  afterEach(() => { process.env = savedEnv; jest.restoreAllMocks(); });

  it('serves health and catalog with server-side prices and security headers', async () => {
    const health = await request(server).get('/health');
    expect(health.status).toBe(200);
    expect(health.text).toBe('{"ok": true}');
    expect(health.headers['cache-control']).toBe('no-store');
    expect(health.headers['x-powered-by']).toBeUndefined();
    const catalog = await request(server).get('/api/catalog');
    expect(catalog.body.enabled).toBe(true);
    expect(catalog.body.products).toHaveLength(11);
    expect(catalog.body.products[1]).toEqual(
      { id: 'pine-express', name: 'Pine Express', kind: 'Cocktail', image: 'pineapple-express.jpg', price: 600000, cans: 1 });
    expect(catalog.body.products[5]).toEqual(
      { id: 'strawberry-bliss', name: 'Strawberry Bliss', kind: 'Mocktail', image: 'strawberry-bliss.jpg', price: 500000, cans: 1 });
    expect(catalog.body.products[7]).toEqual(
      { id: 'date-night', name: 'Date Night', kind: 'Bundle', image: 'date-night.jpg', price: 2400000, cans: 4 });
  });

  it('routes exactly: unknown api 404, other methods 405, no case/trailing-slash/HEAD leniency', async () => {
    expect(await request(server).get('/api/nope').then((r) => [r.status, r.body])).toEqual(
      [404, { error: 'Endpoint not found.', reference: null }]);
    expect((await request(server).post('/health')).status).toBe(405);
    expect((await request(server).get('/health/')).status).toBe(404);
    expect((await request(server).get('/HEALTH')).status).toBe(404);
    expect((await request(server).post('/API/ORDERS')).status).toBe(405);
    expect((await request(server).head('/health')).status).toBe(405);
    expect((await request(server).head('/api/catalog')).status).toBe(404);
    expect((await request(server).options('/health')).status).toBe(405);
  });

  it('enforces body size limits and JSON validity', async () => {
    const empty = await request(server).post('/api/verify');
    expect([empty.status, empty.body.error]).toEqual([413, 'Request too large or empty.']);
    const big = await request(server).post('/api/verify').send('x'.repeat(32769));
    expect(big.status).toBe(413);
    const bad = await request(server).post('/api/verify').set('Content-Type', 'text/plain').send('{nope');
    expect([bad.status, bad.body.error]).toEqual([400, 'Invalid JSON.']);
    const list = await request(server).post('/api/verify').set('Content-Type', 'text/plain').send('[]');
    expect([list.status, list.body.error]).toEqual([400, 'Invalid request.']);
  });

  it('allows extra CORS_ORIGINS for local development', async () => {
    process.env.CORS_ORIGINS = 'http://localhost:5173/, http://127.0.0.1:5173';
    const res = await request(server).options('/api/orders').set('Origin', 'http://localhost:5173');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-headers']).toBe('Content-Type, Authorization');
  });

  it('validates admin pages and hides internal errors', async () => {
    const auth = { Authorization: 'Bearer ' + 't'.repeat(48) };
    expect((await request(server).get('/api/admin/orders?page=0').set(auth)).status).toBe(400);
    expect((await request(server).get('/api/admin/orders?page=abc').set(auth)).status).toBe(400);
    expect((await request(server).get('/api/admin/orders?page=&page=2').set(auth)).body.page).toBe(2);
    jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const moduleFake = app.get(PaystackService) as unknown as FakePaystack;
    jest.spyOn(moduleFake, 'request').mockRejectedValue(new Error('secret internals'));
    const res = await request(server).get('/api/admin/orders').set(auth);
    expect([res.status, res.body]).toEqual([500, { error: 'Something went wrong. Please retry or contact Nitecap.' }]);
  });

  it('rejects an invalid FULFILMENT_OPTIONS configuration with 503', async () => {
    process.env.FULFILMENT_OPTIONS = '[{"id":"delivery","label":"Delivery","fee_naira":1.0,"requires_address":true}]';
    expect((await request(server).get('/api/catalog')).status).toBe(503);
  });
});
