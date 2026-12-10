/**
 * Small helpers that reproduce the Python semantics server.py relied on
 * (json module output, int-vs-float typing, str.strip/len, dict access errors).
 * Order signatures must stay byte-compatible with records signed by server.py.
 */

/** A JSON number written with a fraction or exponent (Python parses it as float). */
export class PyFloat {
  constructor(readonly value: number) {}
  toJSON(): number {
    return this.value;
  }
}

export type Dict = Record<string, unknown>;

export function isDict(value: unknown): value is Dict {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Python's `type(x) is int` (bool and float excluded). */
export function isInt(value: unknown): value is number | bigint {
  return (typeof value === 'number' && Number.isInteger(value)) || typeof value === 'bigint';
}

/**
 * json.loads equivalent: floats stay distinguishable from ints, and integers
 * beyond 2**53 stay exact (as bigint), like Python's arbitrary-precision int.
 */
export function parseJson(text: string): unknown {
  return JSON.parse(text, function (this: unknown, _key: string, value: unknown, context?: { source?: string }) {
    if (typeof value !== 'number' || context?.source === undefined) return value;
    if (/[.eE]/.test(context.source)) return new PyFloat(value);
    if (!Number.isSafeInteger(value)) return BigInt(context.source);
    return value;
  } as (key: string, value: unknown) => unknown);
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/** json.loads(bytes): UTF-8 with optional BOM. */
export function parseJsonBytes(raw: Buffer): unknown {
  return parseJson(UTF8.decode(raw));
}

/** Characters for which Python's str.isspace() is true (also what `\s` matches in `re`). */
export const PY_WS = '\\t\\n\\x0b\\x0c\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const STRIP = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, 'g');

export function pyStrip(value: string): string {
  return value.replace(STRIP, '');
}

/** len() of a Python str counts code points, not UTF-16 units. */
export function pyLen(value: string): number {
  let n = 0;
  for (const _ of value) n++;
  return n;
}

/** dict.get(key, default); raises like Python when the receiver is not a dict. */
export function get(obj: unknown, key: string, fallback: unknown = null): unknown {
  if (!isDict(obj)) throw new TypeError(`'.get' on non-dict (${key})`);
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : fallback;
}

/** dict[key]; raises like Python's KeyError/TypeError. */
export function item(obj: unknown, key: string): unknown {
  if (!isDict(obj)) throw new TypeError(`subscript on non-dict (${key})`);
  if (!Object.prototype.hasOwnProperty.call(obj, key)) throw new TypeError(`KeyError: ${key}`);
  return obj[key];
}

/** Iterating a Python value in a for loop. */
export function pyIter(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isDict(value)) return Object.keys(value);
  if (typeof value === 'string') return [...value];
  throw new TypeError('object is not iterable');
}

type Numeric = number | bigint;
function numeric(value: unknown): Numeric | undefined {
  if (typeof value === 'number' || typeof value === 'bigint') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof PyFloat) return value.value;
  return undefined;
}

/** Python `==` for JSON-shaped values (1 == 1.0 == True; dicts/lists compared deeply). */
export function pyEq(a: unknown, b: unknown): boolean {
  const x = numeric(a);
  const y = numeric(b);
  if (x !== undefined || y !== undefined) {
    // eslint-disable-next-line eqeqeq
    return x !== undefined && y !== undefined && x == y;
  }
  if (a === null || b === null || typeof a === 'string' || typeof b === 'string') return a === b;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => pyEq(v, b[i]));
  }
  if (isDict(a) && isDict(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length &&
      keys.every((k) => Object.prototype.hasOwnProperty.call(b, k) && pyEq(a[k], b[k]));
  }
  return a === b;
}

/** Python `<`; raises TypeError for unorderable operands like Python 3. */
export function pyLt(a: unknown, b: unknown): boolean {
  const x = numeric(a);
  const y = numeric(b);
  if (x !== undefined && y !== undefined) return x < y;
  if (typeof a === 'string' && typeof b === 'string') return comparePy(a, b) < 0;
  throw new TypeError("'<' not supported between these operands");
}

/** Code-point string ordering (Python), not UTF-16 unit ordering (JS default). */
export function comparePy(a: string, b: string): number {
  const ia = a[Symbol.iterator]();
  const ib = b[Symbol.iterator]();
  for (;;) {
    const ca = ia.next();
    const cb = ib.next();
    if (ca.done || cb.done) return (ca.done ? 0 : 1) - (cb.done ? 0 : 1);
    const d = ca.value.codePointAt(0)! - cb.value.codePointAt(0)!;
    if (d !== 0) return d;
  }
}

/** float.__repr__ (shortest round-trip, Python's choice between fixed and exponent notation). */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return 'NaN';
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity';
  if (x === 0) return Object.is(x, -0) ? '-0.0' : '0.0';
  const sign = x < 0 ? '-' : '';
  const [mantissa, exp] = Math.abs(x).toExponential().split('e');
  const digits = mantissa.replace('.', '');
  const decpt = Number(exp) + 1;
  if (decpt > 16 || decpt < -3) {
    const e = decpt - 1;
    const rest = digits.length > 1 ? '.' + digits.slice(1) : '';
    return `${sign}${digits[0]}${rest}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  }
  if (decpt <= 0) return `${sign}0.${'0'.repeat(-decpt)}${digits}`;
  if (decpt >= digits.length) return `${sign}${digits}${'0'.repeat(decpt - digits.length)}.0`;
  return `${sign}${digits.slice(0, decpt)}.${digits.slice(decpt)}`;
}

const SHORT_ESCAPES: Record<string, string> = {
  '"': '\\"', '\\': '\\\\', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f',
};

function encodeString(value: string, ensureAscii: boolean): string {
  const pattern = ensureAscii ? /[\\"]|[^ -~]/g : /[\x00-\x1f\\"]/g;
  return '"' + value.replace(pattern, (ch) =>
    SHORT_ESCAPES[ch] ?? '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
}

export interface DumpsOptions {
  sortKeys?: boolean;
  ensureAscii?: boolean;
  separators?: [string, string];
}

/** json.dumps(value, ...) with Python's defaults: ensure_ascii=True, separators (", ", ": "). */
export function dumps(value: unknown, options: DumpsOptions = {}): string {
  const { sortKeys = false, ensureAscii = true, separators = [', ', ': '] } = options;
  const [itemSep, keySep] = separators;
  const encode = (v: unknown): string => {
    if (v === null || v === undefined) return 'null';
    if (v === true) return 'true';
    if (v === false) return 'false';
    if (typeof v === 'string') return encodeString(v, ensureAscii);
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof PyFloat) return floatRepr(v.value);
    if (typeof v === 'number') {
      if (Number.isSafeInteger(v)) return String(v);
      return Number.isInteger(v) ? BigInt(v).toString() : floatRepr(v);
    }
    if (Array.isArray(v)) return '[' + v.map(encode).join(itemSep) + ']';
    if (isDict(v)) {
      const keys = Object.keys(v);
      if (sortKeys) keys.sort(comparePy);
      return '{' + keys.map((k) => encodeString(k, ensureAscii) + keySep + encode(v[k])).join(itemSep) + '}';
    }
    throw new TypeError(`Object of type ${typeof v} is not JSON serializable`);
  };
  return encode(value);
}

/** json.dumps(record, sort_keys=True, separators=(",", ":"), ensure_ascii=False) */
export function canonicalJson(value: unknown): string {
  return dumps(value, { sortKeys: true, ensureAscii: false, separators: [',', ':'] });
}
