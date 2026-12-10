import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useTitle } from '../hooks/useTitle';

interface AdminOrder {
  reference: string;
  created_at: number;
  paid_at: string | null;
  status: string;
  amount: number;
  charged_amount?: number;
  payload: {
    customer: { name: string; email: string; phone: string };
    items: { name: string; quantity: number }[];
    fulfilment: { label: string };
    address: string;
    notes: string;
    schedule?: { label: string };
  };
}
interface Page { orders: AdminOrder[]; page: number; has_more: boolean }

const naira = (kobo: number) => '₦' + (kobo / 100).toLocaleString();

/** Private order desk. Reads paid orders from Paystack via the API; the token is never stored. */
export default function OrderDesk() {
  useTitle('Order desk — Nitecap');
  const [token, setToken] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex,nofollow';
    document.head.append(meta);
    return () => meta.remove();
  }, []);

  const load = async (t = token, p = page) => {
    setStatus('Loading…');
    try {
      const result = await api<Page>(`/api/admin/orders?page=${p}`, { token: t });
      setData(result); setPage(p);
      setStatus(`Page ${p}: ${result.orders.length} Nitecap orders. Only PAID orders are ready for fulfilment.`);
    } catch (error) {
      setStatus((error as Error).message || 'Unable to load orders.');
    }
  };

  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem('token') as HTMLInputElement;
    const t = input.value; input.value = '';
    setToken(t); load(t, 1);
  };
  const lock = () => { setToken(''); setData(null); setPage(1); setStatus('Order desk locked.'); };

  const btn = 'btn !px-5 !py-3 text-sm';
  return (
    <section className="min-h-svh bg-whip px-gutter pt-[clamp(120px,12vw,170px)] pb-24 text-clay">
      <h1 className="text-[clamp(40px,6vw,84px)] leading-none">Order desk</h1>
      <p className="mt-4 max-w-xl text-clay-soft">Use the admin token stored in your Render environment. Customer details are private.</p>

      {!data && (
        <form onSubmit={login} className="mt-8 flex max-w-xl flex-wrap items-end gap-3">
          <label className="flex-1">
            <span className="caps mb-2 block">Admin token</span>
            <input name="token" type="password" autoComplete="off" required minLength={32}
              className="w-full rounded-xl bg-white/70 px-4 py-3 shadow-[inset_0_0_0_1.5px_var(--clay)] focus:outline-none" />
          </label>
          <button className={btn} type="submit">Load orders</button>
        </form>
      )}
      <p role="status" className="mt-5 text-sm">{status}</p>

      {data && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={btn} type="button" onClick={() => load()}>Refresh</button>
            {page > 1 && <button className={btn} type="button" onClick={() => load(token, page - 1)}>Previous page</button>}
            {data.has_more && <button className={btn} type="button" onClick={() => load(token, page + 1)}>Next page</button>}
            <button className={`${btn} btn-ghost`} type="button" onClick={lock}>Lock order desk</button>
          </div>
          <div className="mt-6 overflow-auto rounded-brand shadow-[inset_0_0_0_1.5px_var(--clay)]">
            <table className="w-full min-w-[900px] border-collapse text-left text-sm [&_td]:border-t [&_td]:border-line-light [&_td]:p-3 [&_td]:align-top [&_td]:whitespace-pre-line [&_th]:p-3">
              <thead className="bg-clay text-whip"><tr><th>Order</th><th>Customer</th><th>Items</th><th>Fulfilment</th><th>Payment</th></tr></thead>
              <tbody>
                {data.orders.map(o => (
                  <tr key={o.reference}>
                    <td>{o.reference}{'\n'}{new Date(o.created_at * 1000).toLocaleString()}</td>
                    <td>{o.payload.customer.name}{'\n'}{o.payload.customer.email}{'\n'}{o.payload.customer.phone}</td>
                    <td>{o.payload.items.map(i => `${i.name} × ${i.quantity}`).join('\n')}</td>
                    <td>{o.payload.fulfilment.label}{'\n'}<b>{o.payload.schedule?.label ?? 'As soon as possible'}</b>{'\n'}{o.payload.address}{'\n'}{o.payload.notes}</td>
                    <td>
                      <b className={o.status === 'paid' ? 'text-green-700' : 'text-amber-700'}>{o.status.toUpperCase()}</b>
                      {'\n'}Order {naira(o.amount)}{'\n'}Charged {naira(o.charged_amount || o.amount)}{'\n'}
                      {o.paid_at ? `Paid ${new Date(o.paid_at).toLocaleString()}` : 'Do not fulfil until paid'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
