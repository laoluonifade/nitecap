import { canonicalJson, dumps, floatRepr, parseJson } from '../src/common/py';
import { signature } from '../src/checkout/signing';

// Expected values were produced by CPython 3.14 with:
//   json.dumps(record, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
//   hmac.new(KEY.encode(), canonical.encode(), hashlib.sha256).hexdigest()
const KEY = 'nitecap-test-signing-key-0123456789abcdef';

describe('order signature (byte-compatible with server.py)', () => {
  const saved = process.env.ORDER_SIGNING_KEY;
  beforeEach(() => { process.env.ORDER_SIGNING_KEY = KEY; });
  afterAll(() => { process.env.ORDER_SIGNING_KEY = saved; if (saved === undefined) delete process.env.ORDER_SIGNING_KEY; });

  it('matches a fixed Python vector for a realistic order with non-ASCII text', () => {
    const record = {
      version: 1,
      reference: 'NC-0123456789abcdef0123456789abcdef',
      order: {
        customer: { name: 'Ad\xe9b\xe1y\u1ecd\u0300 \u1eccl\xe1', email: 'ade@example.com', phone: '+234 800 000 0000' },
        items: [
          { id: 'mojito-mood', name: 'Mojito Mood', quantity: 2, unit_price: 500000 },
          { id: 'strawberry-bliss', name: 'Strawberry Bliss', quantity: 1, unit_price: 500000 },
        ],
        fulfilment: { id: 'delivery', label: 'Delivery \u2014 no delivery fee', fee_naira: 0, requires_address: true },
        address: '12 \xc0j\u1ecd Street, Lagos \u{1f379}',
        notes: 'Ring "twice"\\n\nthanks\t\x01\x7f',
      },
      amount: 1500000,
      created_at: 1765375200,
    };
    expect(canonicalJson(record)).toBe(
      '{"amount":1500000,"created_at":1765375200,"order":{"address":"12 \xc0j\u1ecd Street, Lagos \u{1f379}",' +
      '"customer":{"email":"ade@example.com","name":"Ad\xe9b\xe1y\u1ecd\u0300 \u1eccl\xe1","phone":"+234 800 000 0000"},' +
      '"fulfilment":{"fee_naira":0,"id":"delivery","label":"Delivery \u2014 no delivery fee","requires_address":true},' +
      '"items":[{"id":"mojito-mood","name":"Mojito Mood","quantity":2,"unit_price":500000},' +
      '{"id":"strawberry-bliss","name":"Strawberry Bliss","quantity":1,"unit_price":500000}],' +
      '"notes":"Ring \\"twice\\"\\\\n\\nthanks\\t\\u0001\x7f"},"reference":"NC-0123456789abcdef0123456789abcdef","version":1}');
    expect(signature(record)).toBe('86c6416d449e7d7e981b28e6a13973606769222dcb7ccc4535577b7189995067');
  });

  it('matches Python for floats, big ints, escapes and code-point key order', () => {
    const text = String.raw`{"z":1,"a":[2.0,1.5,1e16,1e-5,0.0001,-0.0,123456789012345678901234567890,true,false,null],"\uffff":"bmp","\ud83d\ude00":"astral","B":"\u2028\u0000","\u00e9":{}, "b":[]}`;
    const record = parseJson(text);
    expect(signature(record)).toBe('9ec8f546bcebc6a4abb8983491b126098aa7023e56807a96a008d36dae59d0b7');
    // Plain json.dumps(record) (ensure_ascii=True, ", " / ": ") as used for response bodies.
    expect(dumps(record)).toBe(String.raw`{"z": 1, "a": [2.0, 1.5, 1e+16, 1e-05, 0.0001, -0.0, 123456789012345678901234567890, true, false, null], "\uffff": "bmp", "\ud83d\ude00": "astral", "B": "\u2028\u0000", "\u00e9": {}, "b": []}`);
  });

  it('formats floats like Python repr', () => {
    const cases: Array<[number, string]> = [
      [1, '1.0'], [0.1, '0.1'], [1e16, '1e+16'], [1234567890123456.7, '1234567890123456.8'],
      [1e-4, '0.0001'], [1.5e-7, '1.5e-07'], [123.456, '123.456'], [1e300, '1e+300'], [-2.5, '-2.5'],
    ];
    for (const [value, expected] of cases) expect(floatRepr(value)).toBe(expected);
  });

  it('refuses short signing keys', () => {
    process.env.ORDER_SIGNING_KEY = 'short';
    expect(() => signature({})).toThrow('Checkout is not configured.');
  });
});
