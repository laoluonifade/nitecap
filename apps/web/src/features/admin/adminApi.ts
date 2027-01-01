import { ApiError, API_BASE, api } from '../../lib/api';

export type Status = 'new' | 'out_for_delivery' | 'delivered' | 'cancelled';
export type Range = '7d' | '30d' | '90d' | 'all';
export type Channel = 'website' | 'in_person' | 'whatsapp' | 'instagram' | 'chowdeck' | 'event' | 'other';
export const CHANNEL_LABEL: Record<Channel, string> = {
  website: 'Website', in_person: 'In person', whatsapp: 'WhatsApp', instagram: 'Instagram', chowdeck: 'Chowdeck', event: 'Event', other: 'Other',
};
/** the ones a person can log; website orders arrive on their own */
export const LOGGABLE: Exclude<Channel, 'website'>[] = ['in_person', 'whatsapp', 'instagram', 'chowdeck', 'event', 'other'];
export interface Attachment { id: string; name: string; type: string; size: number }

export interface AdminOrder {
  reference: string;
  payment_status: 'pending' | 'paid';
  status: Status;
  customer: { name: string; email: string; phone: string };
  items: { id: string; name: string; quantity: number; unit_price: number }[];
  cans: number;
  fulfilment: { id: string; label: string; fee: number };
  address: string;
  notes: string;
  schedule: string | null;
  amount: number;
  charged_amount: number | null;
  created_at: string;
  paid_at: string | null;
  updated_at: string;
  channel: Channel;
  delivery_date: string | null;
  created_by: string | null;
  updated_by: string | null;
  attachments: Attachment[];
}
export interface OrderPage { orders: AdminOrder[]; total: number; page: number; pages: number }

interface Totals { orders: number; revenue: number; cans: number; delivery: number; average: number }
export interface Stats {
  range: Range;
  totals: Totals;
  previous: Totals | null;
  series: { unit: 'day' | 'month'; points: { label: string; revenue: number; orders: number }[] };
  products: { id: string; name: string; quantity: number; revenue: number }[];
  zones: { label: string; orders: number }[];
  channels: { channel: Channel; orders: number; revenue: number }[];
  statuses: Record<Status, number>;
  to_deliver: number;
  unpaid_checkouts: number;
}

export const STATUS_LABEL: Record<Status, string> = {
  new: 'New', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled',
};

/* ---------- session (this browser only; expires server-side after 12h) ---------- */

const KEY = 'nitecap-admin';
export interface Session { token: string; username: string; expires_at: number }

export const session = {
  get(): Session | null {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || 'null') as Session | null;
      return s && s.expires_at > Date.now() / 1000 ? s : null;
    } catch { return null; }
  },
  set(s: Session) { localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { localStorage.removeItem(KEY); },
};

export const login = (username: string, password: string) =>
  api<Session>('/api/admin/login', { body: { username, password } });

/** Authenticated call; a 401 means the session ended, so the caller signs out. */
export async function adminApi<T>(path: string, onSignedOut: () => void, body?: unknown): Promise<T> {
  const s = session.get();
  if (!s) { onSignedOut(); throw new ApiError('Please sign in.', 401); }
  try {
    return await api<T>(path, { token: s.token, body });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) { session.clear(); onSignedOut(); }
    throw error;
  }
}

export interface NewSale {
  channel: Exclude<Channel, 'website'>;
  sale_date: string;
  items: { id: string; quantity: number }[];
  total_naira: number;
  customer_name: string;
  customer_phone: string;
  address: string;
  delivery_date: string | null;
  notes: string;
  attachments: { name: string; data: string }[];
  /** editing only: existing files to keep */
  keep_attachments?: string[];
}

/** The file bytes, fetched with the session token (a plain link can't carry it). */
export async function fetchAttachment(id: string, onSignedOut: () => void): Promise<Blob> {
  const s = session.get();
  if (!s) { onSignedOut(); throw new ApiError('Please sign in.', 401); }
  const res = await fetch(`${API_BASE}/api/admin/attachments/${id}`, { headers: { Authorization: `Bearer ${s.token}` } });
  if (res.status === 401) { session.clear(); onSignedOut(); }
  if (!res.ok) throw new ApiError('Could not open that file.', res.status);
  return res.blob();
}

/** File → base64 (no data: prefix) for the JSON body. */
export const toBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
  reader.readAsDataURL(file);
});

export const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** "Sat 3 Jan 2027" from "2027-01-03" */
export const dayLong = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
/** today in Lagos as YYYY-MM-DD */
export const lagosToday = () => new Date(Date.now() + 3600_000).toISOString().slice(0, 10);

/* ---------- formatting ---------- */

/** ₦12,500 */
export const naira = (kobo: number) => '₦' + Math.round(kobo / 100).toLocaleString('en-NG');
/** ₦1.2M, ₦350k, ₦900 */
export function nairaShort(kobo: number): string {
  const n = kobo / 100;
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `₦${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}k`;
  return `₦${Math.round(n)}`;
}
const LAGOS = { timeZone: 'Africa/Lagos' } as const;
/** "20 Dec, 18:30" in Lagos time */
export const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { ...LAGOS, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** "Sat 20 Dec" from "2026-12-20", "Dec 2026" from "2026-12" */
export function dayLabel(label: string, long = false): string {
  if (label.length === 7) return new Date(`${label}-01T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', month: 'short', year: 'numeric' });
  return new Date(`${label}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...(long ? { weekday: 'short' } : {}), day: 'numeric', month: 'short' });
}
