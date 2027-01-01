import { randomBytes } from 'node:crypto';
import { Problem } from '../common/problem';
import { Dict, isDict } from '../common/py';
import { lagosDate, PRODUCTS } from '../checkout/orders';
import type { Status } from './order-store.service';

/** Where a hand-logged sale came from. Website orders use 'website' and are never created here. */
export const CHANNELS = ['in_person', 'whatsapp', 'instagram', 'chowdeck', 'event', 'other'] as const;
export type Channel = (typeof CHANNELS)[number] | 'website';

export const MAX_FILES = 5;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_BYTES = 12 * 1024 * 1024;
/** base64 of MAX_TOTAL_BYTES plus room for the rest of the form */
export const MAX_SALE_BODY_BYTES = Math.ceil(MAX_TOTAL_BYTES / 3) * 4 + 64 * 1024;
const EARLIEST = '2024-01-01';

const CATALOG = new Map(PRODUCTS.map((p) => [p[0], p] as const));

/** Only files a browser can show safely, recognised by their first bytes rather than their name. */
const FILE_TYPES: { type: string; matches: (b: Buffer) => boolean }[] = [
  { type: 'application/pdf', matches: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { type: 'image/png', matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { type: 'image/jpeg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { type: 'image/webp', matches: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
];

export interface SaleFile { name: string; type: string; data: Buffer }
export interface ManualSale {
  reference: string;
  channel: (typeof CHANNELS)[number];
  saleDate: string;
  createdAt: Date;
  items: { id: string; name: string; quantity: number; unit_price: number }[];
  cans: number;
  amount: number;
  customer: { name: string; phone: string };
  address: string;
  deliveryDate: string | null;
  notes: string;
  status: Status;
  files: SaleFile[];
}

const isDay = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

function text(body: Dict, key: string, max: number, label: string): string {
  const value = body[key] ?? '';
  if (typeof value !== 'string') throw new Problem(`${label} must be text.`);
  const clean = value.replace(/\s+/g, ' ').trim();
  if ([...clean].length > max) throw new Problem(`${label} is too long (max ${max} characters).`);
  return clean;
}

function safeName(name: unknown, type: string): string {
  const ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[type]!;
  const base = typeof name === 'string' ? name.replace(/[\u0000-\u001f"\\/<>:|?*]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  return base || `attachment.${ext}`;
}

/** Check and normalise a sale typed in on the dashboard. Throws a 400 Problem with a readable message. */
export function validateSale(body: Dict, now = Date.now()): ManualSale {
  const today = lagosDate(0, now);

  const channel = body.channel;
  if (typeof channel !== 'string' || !(CHANNELS as readonly string[]).includes(channel)) throw new Problem('Choose where the sale came from.');

  const saleDate = body.sale_date;
  if (!isDay(saleDate)) throw new Problem('Enter the date of the sale.');
  if (saleDate > today) throw new Problem('The sale date can’t be in the future.');
  if (saleDate < EARLIEST) throw new Problem('That sale date is too far back.');

  const rawItems = body.items;
  if (!Array.isArray(rawItems) || rawItems.length < 1) throw new Problem('Add at least one product.');
  if (rawItems.length > 30) throw new Problem('Too many products on one sale.');
  const merged = new Map<string, number>();
  for (const item of rawItems) {
    if (!isDict(item) || typeof item.id !== 'string' || !CATALOG.has(item.id)) throw new Problem('One of the products isn’t on the menu.');
    const q = item.quantity;
    if (typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > 9999) throw new Problem('Each quantity must be a whole number from 1.');
    merged.set(item.id, (merged.get(item.id) ?? 0) + q);
  }
  const items = [...merged].map(([id, quantity]) => {
    const [, name, , , price] = CATALOG.get(id)!;
    return { id, name, quantity, unit_price: price };
  });
  const cans = [...merged].reduce((n, [id, q]) => n + q * CATALOG.get(id)![5], 0);

  const total = body.total_naira;
  if (typeof total !== 'number' || !Number.isInteger(total) || total < 0 || total > 100_000_000) {
    throw new Problem('Enter the total in naira, as a whole number.');
  }

  let deliveryDate: string | null = null;
  if (body.delivery_date !== undefined && body.delivery_date !== null && body.delivery_date !== '') {
    if (!isDay(body.delivery_date)) throw new Problem('Enter a valid delivery date.');
    if (body.delivery_date < EARLIEST || body.delivery_date > lagosDate(366, now)) throw new Problem('That delivery date is out of range.');
    deliveryDate = body.delivery_date;
  }

  const rawFiles = body.attachments ?? [];
  if (!Array.isArray(rawFiles)) throw new Problem('Invalid attachments.');
  if (rawFiles.length > MAX_FILES) throw new Problem(`Attach at most ${MAX_FILES} files.`);
  let totalBytes = 0;
  const files = rawFiles.map((f): SaleFile => {
    if (!isDict(f) || typeof f.data !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(f.data)) throw new Problem('An attachment could not be read.');
    const data = Buffer.from(f.data, 'base64');
    if (data.length === 0) throw new Problem('An attachment is empty.');
    if (data.length > MAX_FILE_BYTES) throw new Problem('Each attachment must be 5 MB or smaller.');
    totalBytes += data.length;
    const kind = FILE_TYPES.find((t) => t.matches(data));
    if (!kind) throw new Problem('Attachments must be PDF, JPG, PNG or WebP files.');
    return { name: safeName(f.name, kind.type), type: kind.type, data };
  });
  if (totalBytes > MAX_TOTAL_BYTES) throw new Problem('Attachments are too large together (max 12 MB).');

  // today's sales keep the real time; back-dated ones are placed at midday Lagos time
  const createdAt = saleDate === today ? new Date(now) : new Date(`${saleDate}T12:00:00+01:00`);
  const status: Status = deliveryDate && deliveryDate > today ? 'new' : 'delivered';

  return {
    reference: 'MN-' + randomBytes(16).toString('hex'),
    channel: channel as ManualSale['channel'],
    saleDate, createdAt, items, cans,
    amount: total * 100,
    customer: { name: text(body, 'customer_name', 120, 'Customer name'), phone: text(body, 'customer_phone', 40, 'Phone number') },
    address: text(body, 'address', 300, 'Address'),
    deliveryDate,
    notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 1000) : '',
    status, files,
  };
}
