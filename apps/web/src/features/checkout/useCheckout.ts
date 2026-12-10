import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, money } from '../../lib/api';
import { session } from '../../lib/motion';
import { loadPaystack } from './paystack';

export interface Product { id: string; name: string; kind: string; image: string; price: number }
export interface Fulfilment { id: string; label: string; fee_naira: number; requires_address: boolean }
export interface ScheduleConfig { windows: { id: string; label: string }[]; earliest: string; latest: string }
interface Catalog { products: Product[]; fulfilment: Fulfilment[]; schedule?: ScheduleConfig; enabled: boolean }
interface Pending {
  reference: string;
  access_code?: string;
  status?: 'paid';
  items?: { id: string; quantity: number }[];
  amount?: number;
}
interface VerifyResult { reference: string; status: 'paid' | 'pending'; amount: number; charged_amount?: number }
export interface CustomerForm { name: string; email: string; phone: string; fulfilment_id: string; address: string; notes: string; age_confirmed: boolean; schedule: { date: string; window: string } | null }

const STORAGE_KEY = 'nitecap-payment';
const REFERENCE = /^NC-[a-f0-9]{32}$/;
const MAX_CANS = 1000;
const POLL_MS = 8000, MAX_POLLS = 15;

const storage = {
  get(): Pending | null { try { return JSON.parse(session.get(STORAGE_KEY) || 'null'); } catch { return null; } },
  set(value: Pending) { session.set(STORAGE_KEY, JSON.stringify(value)); },
  clear() { session.remove(STORAGE_KEY); },
};
const newRequestId = () => crypto.randomUUID();

export type Availability = { kind: 'loading' } | { kind: 'ready' } | { kind: 'disabled' } | { kind: 'error' };

/**
 * Basket + Paystack checkout state machine. Prices are display-only; the API
 * recomputes every amount. A deterministic reference (from request_id) makes
 * retries idempotent, and the pending payment survives reloads in sessionStorage.
 */
export function useCheckout() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [availability, setAvailability] = useState<Availability>({ kind: 'loading' });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState('');
  const [showCheck, setShowCheck] = useState(false);
  const [fulfilmentId, setFulfilmentId] = useState('');
  const [bumped, setBumped] = useState<{ id: string; n: number } | null>(null);

  const pendingRef = useRef<Pending | null>(null);
  const paidRef = useRef(false);
  const requestId = useRef(newRequestId());
  const pollTimer = useRef<number | undefined>(undefined);
  const polls = useRef(0);
  /** set when initialization failed but the provider may hold a transaction under this reference */
  const orphanRef = useRef<string | null>(null);

  const setPending = (p: Pending | null) => { pendingRef.current = p; setPendingState(p); };

  const verify = useCallback(async (reference: string) => {
    setChecking(true);
    try {
      const result = await api<VerifyResult>('/api/verify', { body: { reference } });
      if (result.status === 'paid') {
        paidRef.current = true; setPaid(true); clearTimeout(pollTimer.current);
        const next = { ...(pendingRef.current ?? { reference }), reference, amount: result.amount };
        setPending(next); storage.set(next); setShowCheck(false);
        setStatus(`Payment confirmed. Your Nitecap order is received! Order total: ${money(result.amount)}. Paid including Paystack fees: ${money(result.charged_amount || result.amount)}. Reference: ${result.reference}. Keep this reference for any questions about delivery.`);
        return true;
      }
      setStatus(`Payment is not confirmed yet. Resume checkout if you haven't paid, or check again if your payment is processing. Reference: ${reference}.`);
    } catch (error) {
      setStatus(`${(error as Error).message} Your reference: ${reference}.`);
    } finally {
      setChecking(false);
    }
    return false;
  }, []);

  const check = useCallback(async () => {
    const orphan = orphanRef.current;
    if (orphan) {
      // the earlier attempt errored after the provider may have created a transaction
      const ok = await verify(orphan);
      if (ok) orphanRef.current = null;
      return;
    }
    if (pendingRef.current) await verify(pendingRef.current.reference);
  }, [verify]);

  const poll = useCallback(() => {
    clearTimeout(pollTimer.current);
    if (paidRef.current || polls.current++ >= MAX_POLLS) return;
    pollTimer.current = window.setTimeout(async () => { await check(); poll(); }, POLL_MS);
  }, [check]);

  // initial load: catalog, restore a pending payment, ?add= preselect, Paystack callback ?reference=
  useEffect(() => {
    loadPaystack().catch(() => { /* surfaced on submit */ });
    let cancelled = false;
    (async () => {
      try {
        const data = await api<Catalog>('/api/catalog');
        if (cancelled) return;
        setCatalog(data);
        // several zones: make the customer pick one rather than defaulting to the cheapest
        setFulfilmentId(data.fulfilment.length === 1 ? data.fulfilment[0].id : '');
        setAvailability({ kind: data.enabled ? 'ready' : 'disabled' });

        let restored = storage.get();
        if (restored && !REFERENCE.test(restored.reference || '')) { restored = null; storage.clear(); }
        const initial: Record<string, number> = {};
        restored?.items?.forEach(i => { initial[i.id] = i.quantity; });
        const params = new URLSearchParams(location.search);
        const add = params.get('add');
        if (!restored && add && data.products.some(p => p.id === add)) initial[add] = Math.max(1, initial[add] || 0);
        setCart(initial);

        const callback = params.get('reference');
        if (callback && REFERENCE.test(callback)) {
          restored = { reference: callback }; storage.set(restored);
        }
        if (params.has('reference') || params.has('add') || params.has('trxref')) history.replaceState(null, '', location.pathname);
        if (restored) { setPending(restored); setShowCheck(true); await verify(restored.reference); }
      } catch {
        if (!cancelled) setAvailability({ kind: 'error' });
      }
    })();
    return () => { cancelled = true; clearTimeout(pollTimer.current); };
  }, [verify]);

  const locked = !!pending || paid;
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const products = catalog?.products ?? [];
  const subtotal = products.reduce((sum, p) => sum + (cart[p.id] || 0) * p.price, 0);
  const option = catalog?.fulfilment.find(o => o.id === fulfilmentId);
  const fee = (option?.fee_naira || 0) * 100;
  const total = pending?.amount || subtotal + fee;

  const setQuantity = (id: string, value: number) => {
    if (locked || busy) return;
    const next = Math.min(MAX_CANS, Math.max(0, Math.trunc(Number(value) || 0)));
    if (next > (cart[id] || 0)) setBumped(b => ({ id, n: (b?.n ?? 0) + 1 }));
    setCart(c => ({ ...c, [id]: next }));
    requestId.current = newRequestId();
  };

  const touchForm = () => { if (!pendingRef.current) requestId.current = newRequestId(); };

  const submit = async (form: CustomerForm) => {
    if (busy || paidRef.current || !catalog) return;
    setBusy(true);
    try {
      const Paystack = await loadPaystack().catch(() => null);
      if (!Paystack) { setStatus('Paystack could not load. Please check your connection and try again.'); return; }
      let current = pendingRef.current;
      if (!current) {
        const items = catalog.products.filter(p => cart[p.id]).map(p => ({ id: p.id, quantity: cart[p.id] }));
        const result = await api<{ reference: string; access_code?: string; status?: 'paid' }>('/api/orders', {
          body: {
            request_id: requestId.current, items,
            customer: { name: form.name, email: form.email, phone: form.phone },
            fulfilment_id: form.fulfilment_id, address: form.address, notes: form.notes, age_confirmed: form.age_confirmed,
            ...(form.schedule ? { schedule: form.schedule } : {}),
          },
        });
        current = { ...result, items, amount: subtotal + fee };
        setPending(current); storage.set(current);
      }
      setShowCheck(true); orphanRef.current = null;
      if (current.status === 'paid') { await verify(current.reference); return; }
      if (!current.access_code) return;
      new Paystack().resumeTransaction(current.access_code);
      setStatus(`Complete your payment in Paystack. Your order reference is ${current.reference}.`);
      polls.current = 0; poll();
    } catch (error) {
      if (error instanceof ApiError && error.reference) {
        setStatus(`${error.message} Reference: ${error.reference}.`);
        orphanRef.current = error.reference; setShowCheck(true);
      } else setStatus((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => { storage.clear(); location.href = '/order'; };

  const canPay = !busy && !paid && !!catalog?.enabled &&
    (pending ? !!pending.access_code : count > 0 && count <= MAX_CANS);
  const payLabel = busy ? 'Please wait…' : paid ? 'Payment confirmed' : pending ? 'Resume Paystack payment' : 'Pay with Paystack';

  return {
    availability, products, cart, schedule: catalog?.schedule, count, subtotal, fee, total, option, fulfilment: catalog?.fulfilment ?? [],
    fulfilmentId, setFulfilmentId, setQuantity, touchForm, submit, check, startOver,
    pending, paid, busy, checking, locked, status, showCheck, canPay, payLabel, bumped,
  };
}
