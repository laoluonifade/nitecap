import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, money } from '../../lib/api';
import { session } from '../../lib/motion';
import { BUNDLES, FLAVOURS, priceNaira } from '../../data/site';
import { loadPaystack } from './paystack';

/** `cans` is how many cans one unit holds (1 for a single, more for a bundle). */
export interface Product { id: string; name: string; kind: string; image: string; price: number; cans?: number }
export interface Fulfilment { id: string; label: string; fee_naira: number; requires_address: boolean }
export interface ScheduleConfig { windows: { id: string; label: string }[]; earliest: string; latest: string }
/**
 * The lineup is fixed and lives in the site code, so cans render instantly instead of
 * waiting for the API to wake up. The server still re-prices every order from its own list.
 */
const LOCAL_PRODUCTS: Product[] = [
  ...FLAVOURS.map(f => ({ id: f.id, name: f.name, kind: f.kind, image: f.image, price: priceNaira(f) * 100, cans: 1 })),
  ...BUNDLES.map(b => ({ id: b.id, name: b.name, kind: 'Bundle', image: b.image, price: b.priceNaira * 100, cans: b.cans })),
];

interface Catalog { products: Product[]; fulfilment: Fulfilment[]; schedule?: ScheduleConfig; enabled: boolean }
interface Pending {
  reference: string;
  access_code?: string;
  status?: 'paid';
  items?: { id: string; quantity: number }[];
  amount?: number;
  /** kept for the success screen (this browser session only) */
  email?: string;
  delivery?: string;
  when?: string;
}
/** What the success screen shows once Paystack confirms the payment. */
export interface Receipt {
  reference: string; amount: number; charged: number; email?: string; delivery?: string; when?: string;
  items: { id: string; name: string; quantity: number; price: number }[];
}
interface VerifyResult { reference: string; status: 'paid' | 'pending'; amount: number; charged_amount?: number }
export interface CustomerForm { name: string; email: string; phone: string; fulfilment_id: string; address: string; notes: string; age_confirmed: boolean; schedule: { date: string; window: string } | null; whenLabel?: string }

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
  // ?add=<flavour> from a "Add to basket" link preselects one can straight away
  const [cart, setCart] = useState<Record<string, number>>(() => {
    const add = new URLSearchParams(location.search).get('add');
    return add && !storage.get() && LOCAL_PRODUCTS.some(p => p.id === add) ? { [add]: 1 } : {};
  });
  const [pending, setPendingState] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [checking, setChecking] = useState(false);
  const [status, setStatus] = useState('');
  const [showCheck, setShowCheck] = useState(false);
  const [fulfilmentId, setFulfilmentId] = useState('');
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [bumped, setBumped] = useState<{ id: string; n: number } | null>(null);

  const pendingRef = useRef<Pending | null>(null);
  const productsRef = useRef<Product[]>(LOCAL_PRODUCTS);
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
        const named = (next.items ?? []).map(i => {
          const p = productsRef.current.find(x => x.id === i.id);
          return { id: i.id, name: p?.name ?? i.id, quantity: i.quantity, price: (p?.price ?? 0) * i.quantity };
        });
        setReceipt({
          reference: result.reference, amount: result.amount, charged: result.charged_amount || result.amount,
          email: next.email, delivery: next.delivery, when: next.when, items: named,
        });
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
        // a payment in progress wins; otherwise keep whatever they picked while this loaded
        if (restored?.items) setCart(Object.fromEntries(restored.items.map(i => [i.id, i.quantity])));
        const params = new URLSearchParams(location.search);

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
  const products = catalog?.products ?? LOCAL_PRODUCTS;
  productsRef.current = products;
  // total cans, with bundles counted by what's inside
  const count = products.reduce((sum, p) => sum + (cart[p.id] || 0) * (p.cans ?? 1), 0);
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
        current = {
          ...result, items, amount: subtotal + fee,
          email: form.email, delivery: option?.label,
          when: form.schedule ? form.whenLabel : 'As soon as possible',
        };
        setPending(current); storage.set(current);
      }
      setShowCheck(true); orphanRef.current = null;
      if (current.status === 'paid') { await verify(current.reference); return; }
      if (!current.access_code) return;
      const ref = current.reference;
      new Paystack().resumeTransaction(current.access_code, {
        // confirm the moment the popup reports success instead of waiting for the next poll
        onSuccess: () => { setStatus('Payment received, confirming…'); verify(ref).then(ok => { if (!ok) poll(); }); },
        onCancel: () => setStatus(`Payment not completed. Tap "Resume Paystack payment" whenever you're ready. Reference: ${ref}.`),
      });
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
  /** leave the success screen: the order is done, so forget it in this tab */
  const finish = (to: '/' | '/order') => { storage.clear(); location.href = to; };

  const canPay = !busy && !paid && !!catalog?.enabled &&
    (pending ? !!pending.access_code : count > 0 && count <= MAX_CANS);
  const payLabel = busy ? 'Please wait…' : availability.kind === 'loading' ? 'Connecting to checkout…' : paid ? 'Payment confirmed' : pending ? 'Resume Paystack payment' : 'Pay with Paystack';

  return {
    availability, products, cart, schedule: catalog?.schedule, count, subtotal, fee, total, option, fulfilment: catalog?.fulfilment ?? [],
    fulfilmentId, setFulfilmentId, setQuantity, touchForm, submit, check, startOver, finish,
    pending, paid, receipt, busy, checking, locked, status, showCheck, canPay, payLabel, bumped,
  };
}
