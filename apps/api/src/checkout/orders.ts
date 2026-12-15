import { Problem } from '../common/problem';
import { Dict, get, isDict, isInt, parseJson, pyEq, pyLen, pyStrip, PY_WS } from '../common/py';

/** Kobo per single can; never accept prices from the browser. Cocktails ₦6,000, the mocktail ₦5,000. */
export const PRICE = 600000;
export const MOCKTAIL_PRICE = 500000;

/**
 * [id, name, kind, image filename, price in kobo, cans per unit].
 * The web app maps the filename to its own asset.
 */
export const PRODUCTS: ReadonlyArray<readonly [string, string, string, string, number, number]> = [
  ['mojito-mood', 'Mojito Mood', 'Cocktail', 'mojito-mood.jpg', PRICE, 1],
  ['pine-express', 'Pine Express', 'Cocktail', 'pineapple-express.jpg', PRICE, 1],
  ['strawberry-rush', 'Strawberry Rush', 'Cocktail', 'strawberry-bliss.jpg', PRICE, 1],
  ['passion-star', 'Passion Star', 'Cocktail', 'pornstar-martini.jpg', PRICE, 1],
  ['long-nite', 'Long Nite', 'Cocktail', 'long-island.jpg', PRICE, 1],
  ['strawberry-bliss', 'Strawberry Bliss', 'Mocktail', 'strawberry-bliss.jpg', MOCKTAIL_PRICE, 1],
  ['solo-night', 'Solo Night', 'Bundle', 'solo-night.jpg', 1000000, 2],
  ['date-night', 'Date Night', 'Bundle', 'date-night.jpg', 2400000, 4],
  ['gift-box', 'Gift Box', 'Bundle', 'gift-box.jpg', 3000000, 6],
  ['house-party', 'House Party', 'Bundle', 'house-party.jpg', 4400000, 8],
  ['girls-trip', "Girls' Trip", 'Bundle', 'girls-trip.jpg', 5500000, 10],
];
const CATALOG = new Map(PRODUCTS.map((p) => [p[0], p] as const));

const DEFAULT_FULFILMENT =
  '[{"id":"lagos-mainland","label":"Lagos Mainland — ₦3,500","fee_naira":3500,"requires_address":true},{"id":"lagos-mainland-outskirts","label":"Lagos Mainland outskirts — ₦10,000","fee_naira":10000,"requires_address":true},{"id":"lagos-island","label":"Lagos Island — ₦5,000","fee_naira":5000,"requires_address":true},{"id":"lagos-island-outskirts","label":"Lagos Island outskirts — ₦7,000","fee_naira":7000,"requires_address":true},{"id":"nationwide","label":"Nationwide (outside Lagos) — ₦15,000","fee_naira":15000,"requires_address":true}]';

export interface FulfilmentOption extends Dict {
  id: string;
  label: string;
  fee_naira: number;
  requires_address: boolean;
}

export function fulfilment(): FulfilmentOption[] {
  const unavailable = () => new Problem('Fulfilment is temporarily unavailable. Please contact Nitecap.', 503);
  let options: unknown;
  try {
    options = parseJson(process.env.FULFILMENT_OPTIONS ?? DEFAULT_FULFILMENT);
  } catch {
    throw unavailable();
  }
  if (!Array.isArray(options) || options.length > 30) throw unavailable();
  const seen = new Set<string>();
  for (const option of options) {
    if (!isDict(option)) throw unavailable();
    const { id, label, fee_naira: fee, requires_address: requiresAddress } = option;
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,50}$/.test(id) || seen.has(id)) throw unavailable();
    seen.add(id);
    if (typeof label !== 'string' || pyLen(label) < 1 || pyLen(label) > 250) throw unavailable();
    if (!isInt(fee) || fee < 0 || fee > 100000) throw unavailable();
    if (typeof requiresAddress !== 'boolean') throw unavailable();
  }
  return options as FulfilmentOption[];
}

export function ready(): boolean {
  const env = process.env;
  const key = env.PAYSTACK_SECRET_KEY ?? '';
  return (env.CHECKOUT_ENABLED === 'true'
    && (key.startsWith('sk_test_') || key.startsWith('sk_live_'))
    && (env.SITE_URL ?? '').startsWith('https://')
    && pyLen(env.ADMIN_TOKEN ?? '') >= 32
    && pyLen(env.ORDER_SIGNING_KEY ?? '') >= 32
    && fulfilment().length > 0);
}

export function textField(data: Dict, key: string, maximum: number, minimum = 1): string {
  const value = get(data, key, '');
  if (typeof value !== 'string') throw new Problem('Please check your ' + key.replaceAll('_', ' ') + '.');
  const stripped = pyStrip(value);
  const length = pyLen(stripped);
  if (!(minimum <= length && length <= maximum)) {
    throw new Problem('Please check your ' + key.replaceAll('_', ' ') + '.');
  }
  return stripped;
}

const EMAIL = new RegExp(`^[^${PY_WS}@]+@[^${PY_WS}@]+\\.[^${PY_WS}@]+$`);
const PHONE = /^\+?[0-9 ()-]{7,30}$/;

export interface CleanItem extends Dict {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
}

export interface Schedule extends Dict { date: string; window: string; label: string }

export interface CleanOrder extends Dict {
  customer: { name: string; email: string; phone: string };
  items: CleanItem[];
  fulfilment: FulfilmentOption;
  address: string;
  notes: string;
  /** present only when the customer picked a date; absent means "as soon as possible" */
  schedule?: Schedule;
}

/** Scheduled delivery/pickup: customers may book from tomorrow up to MAX_DAYS ahead (Lagos time). */
export const DELIVERY_WINDOWS = [
  { id: 'morning', label: 'Morning, 10am – 1pm' },
  { id: 'afternoon', label: 'Afternoon, 1pm – 5pm' },
  { id: 'evening', label: 'Evening, 5pm – 9pm' },
] as const;
export const SCHEDULE_MIN_DAYS = 1;
export const SCHEDULE_MAX_DAYS = 60;

/** YYYY-MM-DD in Africa/Lagos (UTC+1, no DST), offset by `days`. */
export function lagosDate(days = 0, now = Date.now()): string {
  return new Date(now + 3600_000 + days * 86400_000).toISOString().slice(0, 10);
}

export function scheduleConfig() {
  return {
    windows: DELIVERY_WINDOWS.map((w) => ({ ...w })),
    earliest: lagosDate(SCHEDULE_MIN_DAYS),
    latest: lagosDate(SCHEDULE_MAX_DAYS),
  };
}

function validateSchedule(raw: unknown): Schedule | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isDict(raw)) throw new Problem('Please check your delivery date.');
  const date = get(raw, 'date');
  const windowId = get(raw, 'window');
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || Number.isNaN(Date.parse(date + 'T00:00:00Z'))
      || new Date(date + 'T00:00:00Z').toISOString().slice(0, 10) !== date) {
    throw new Problem('Please check your delivery date.');
  }
  const { earliest, latest } = scheduleConfig();
  if (date < earliest || date > latest) {
    throw new Problem(`Please pick a delivery date between ${earliest} and ${latest}.`);
  }
  const window = DELIVERY_WINDOWS.find((w) => w.id === windowId);
  if (!window) throw new Problem('Please pick a delivery time window.');
  const day = new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
  return { date, window: window.id, label: `${day} · ${window.label}` };
}

export function catalogProducts() {
  return PRODUCTS.map(([id, name, kind, image, price, cans]) => ({ id, name, kind, image, price, cans }));
}

/** Validates a browser order; the amount (kobo) is computed here only. */
export function validate(payload: unknown): [CleanOrder, number] {
  if (!isDict(payload)) throw new Problem('Invalid order.');
  const rawCustomer = get(payload, 'customer');
  if (!isDict(rawCustomer)) throw new Problem('Please enter your contact details.');
  const customer = {
    name: textField(rawCustomer, 'name', 120, 2),
    email: textField(rawCustomer, 'email', 254),
    phone: textField(rawCustomer, 'phone', 30),
  };
  if (!EMAIL.test(customer.email)) throw new Problem('Please enter a valid email address.');
  if (!PHONE.test(customer.phone)) throw new Problem('Please enter a valid phone number.');
  if (get(payload, 'age_confirmed') !== true) throw new Problem('Please confirm that you are 18 or older.');
  const items = get(payload, 'items');
  if (!Array.isArray(items) || items.length < 1 || items.length > PRODUCTS.length) {
    throw new Problem('Please add at least one can.');
  }
  const clean: CleanItem[] = [];
  const seen = new Set<string>();
  let count = 0; // cans, counting bundles by their contents
  let subtotal = 0;
  for (const entry of items) {
    if (!isDict(entry)) throw new Problem('Invalid item.');
    const product = get(entry, 'id');
    const quantity = get(entry, 'quantity');
    if (typeof product !== 'string' || !CATALOG.has(product) || seen.has(product)) {
      throw new Problem('Invalid product selection.');
    }
    if (!isInt(quantity) || quantity < 1 || quantity > 1000) {
      throw new Problem('Please use whole quantities from 1 to 1,000.');
    }
    const [, name, , , price, cans] = CATALOG.get(product)!;
    count += Number(quantity) * cans;
    subtotal += Number(quantity) * price;
    seen.add(product);
    clean.push({ id: product, name, quantity: Number(quantity), unit_price: price });
  }
  if (count > 1000) throw new Problem('For more than 1,000 cans, please contact Nitecap.');
  const fulfilmentId = get(payload, 'fulfilment_id');
  const option = fulfilment().find((o) => pyEq(o.id, fulfilmentId));
  if (option === undefined) throw new Problem('Please select an available delivery or pickup option.');
  const address = textField(payload, 'address', 600, option.requires_address ? 5 : 0);
  const notes = textField(payload, 'notes', 600, 0);
  const schedule = validateSchedule(get(payload, 'schedule'));
  const amount = subtotal + Number(option.fee_naira) * 100;
  const order: CleanOrder = { customer, items: clean, fulfilment: option, address, notes };
  if (schedule) order.schedule = schedule;
  return [order, amount];
}
