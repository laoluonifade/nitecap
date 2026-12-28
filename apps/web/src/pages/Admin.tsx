import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { BUNDLES, FLAVOURS } from '../data/site';
import { useTitle } from '../hooks/useTitle';
import { ApiError } from '../lib/api';
import {
  adminApi, login, naira, nairaShort, session, STATUS_LABEL, when,
  type AdminOrder, type OrderPage, type Range, type Session, type Stats, type Status,
} from '../features/admin/adminApi';
import { RevenueChart } from '../features/admin/RevenueChart';

const card = 'rounded-[20px] bg-whip-light shadow-[inset_0_0_0_1px_var(--line-light)]';
const imageFor = (id: string) => FLAVOURS.find(f => f.id === id)?.image ?? BUNDLES.find(b => b.id === id)?.image;
const tintFor = (id: string) => FLAVOURS.find(f => f.id === id)?.tint ?? '#f6a21a';

/** Private order dashboard at /admin. Not linked from the site and not indexed. */
export default function Admin() {
  useTitle('Admin — Nitecap');
  const [me, setMe] = useState<Session | null>(() => session.get());

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots'; meta.content = 'noindex,nofollow';
    document.head.append(meta);
    document.body.classList.add('bg-whip');
    return () => { meta.remove(); document.body.classList.remove('bg-whip'); };
  }, []);

  return me ? <Dashboard me={me} onSignOut={() => { session.clear(); setMe(null); }} /> : <Login onSignedIn={setMe} />;
}

/* ================= sign in ================= */

function Login({ onSignedIn }: { onSignedIn: (s: Session) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try {
      const s = await login(String(data.get('username')), String(data.get('password')));
      session.set(s); onSignedIn(s);
    } catch (err) {
      setError((err as Error).message || 'Could not sign in.');
    } finally { setBusy(false); }
  };
  const input = 'w-full rounded-xl bg-whip/10 px-4 py-3.5 text-[15px] text-whip shadow-[inset_0_0_0_1px_var(--line-dark)] transition focus:bg-whip/15 focus:shadow-[inset_0_0_0_2px_var(--whip)] focus:outline-none';
  return (
    <main className="grid min-h-svh place-items-center bg-clay px-5 text-whip">
      <form onSubmit={submit} className="w-full max-w-[380px]">
        <img src="/brand/logo-stacked-on-dark.svg" alt="Nitecap" className="mx-auto mb-8 w-[150px]" />
        <h1 className="mb-1 text-center text-[30px]">Order dashboard</h1>
        <p className="mb-7 text-center text-[15px] text-whip-dim">Sign in to see and manage orders.</p>
        <label className="mb-3.5 block"><span className="mb-1.5 block text-[13px] text-whip-dim">Email</span>
          <input className={input} name="username" type="text" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="username" required autoFocus /></label>
        <label className="mb-5 block"><span className="mb-1.5 block text-[13px] text-whip-dim">Password</span>
          <input className={input} name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p role="alert" className="mb-4 rounded-xl bg-[#e5484d]/15 px-4 py-3 text-sm text-[#ffb4b4]">{error}</p>}
        <button className="btn btn-lg w-full [--bg:var(--whip)] [--fg:var(--clay)] [--hover-bg:var(--color-sun)]" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}

/* ================= dashboard ================= */

const RANGES: { id: Range; label: string }[] = [
  { id: '7d', label: '7 days' }, { id: '30d', label: '30 days' }, { id: '90d', label: '90 days' }, { id: 'all', label: 'All time' },
];
type Filter = Status | 'all' | 'unpaid';
type View = 'overview' | 'orders';

const FILTERS: { id: Filter; label: string; title: string; dot?: string; empty: string }[] = [
  { id: 'new', label: 'New', title: 'New orders', dot: '#fbda68', empty: 'All caught up. No new orders waiting.' },
  { id: 'out_for_delivery', label: 'Out for delivery', title: 'Out for delivery', dot: '#8fb2ff', empty: 'Nothing on the road right now.' },
  { id: 'delivered', label: 'Delivered', title: 'Delivered', dot: '#6fcf97', empty: 'No delivered orders yet.' },
  { id: 'cancelled', label: 'Cancelled', title: 'Cancelled', dot: 'var(--whip-dim)', empty: 'No cancelled orders.' },
  { id: 'all', label: 'All orders', title: 'All orders', empty: 'No paid orders yet.' },
  { id: 'unpaid', label: 'Unpaid', title: 'Unpaid checkouts', dot: '#ff9f80', empty: 'Everyone who started checkout paid.' },
];
const filterOf = (id: string | null): Filter => (FILTERS.some(f => f.id === id) ? (id as Filter) : 'new');

function Dashboard({ me, onSignOut }: { me: Session; onSignOut: () => void }) {
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'orders' ? 'orders' : 'overview';
  const filter = filterOf(params.get('status'));

  const [range, setRange] = useState<Range>('30d');
  const [stats, setStats] = useState<Stats | null>(null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<OrderPage | null>(null);
  const [open, setOpen] = useState<AdminOrder | null>(null);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const call = useCallback(<T,>(path: string, body?: unknown) => adminApi<T>(path, onSignOut, body), [onSignOut]);

  const loadStats = useCallback(async () => {
    try { setStats(await call<Stats>(`/api/admin/stats?range=${range}`)); setError(''); }
    catch (e) { if (!(e instanceof ApiError && e.status === 401)) setError((e as Error).message); }
  }, [call, range]);
  const loadOrders = useCallback(async () => {
    if (view !== 'orders') return;
    try { setList(await call<OrderPage>(`/api/admin/orders?status=${filter}&page=${page}&q=${encodeURIComponent(q)}`)); }
    catch (e) { if (!(e instanceof ApiError && e.status === 401)) setError((e as Error).message); }
  }, [call, view, filter, page, q]);

  useEffect(() => { loadStats(); }, [loadStats]);
  useEffect(() => { const t = setTimeout(loadOrders, q ? 250 : 0); return () => clearTimeout(t); }, [loadOrders, q]);
  // keep it fresh while the tab is open
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') { loadStats(); loadOrders(); } }, 60_000);
    return () => clearInterval(t);
  }, [loadStats, loadOrders]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);

  const go = (next: View, status: Filter = 'new') => {
    setParams(next === 'orders' ? { view: 'orders', status } : {});
    if (next !== view || status !== filter) { setList(null); setPage(1); setQ(''); }
    setMenu(false);
    window.scrollTo({ top: 0 });
  };
  const changeStatus = async (o: AdminOrder, status: Status) => {
    const updated = await call<AdminOrder>(`/api/admin/orders/${o.reference}/status`, { status });
    setOpen(updated);
    setToast(`${o.customer.name.split(' ')[0]}'s order is now ${STATUS_LABEL[status].toLowerCase()}.`);
    loadStats(); loadOrders();
  };

  const sidebar = (
    <Sidebar view={view} filter={filter} counts={stats?.statuses} me={me} onGo={go} onSignOut={onSignOut} />
  );

  return (
    <div className="min-h-svh bg-whip text-clay lg:pl-[264px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] lg:block">{sidebar}</aside>
      <MobileMenu open={menu} onClose={() => setMenu(false)}>{sidebar}</MobileMenu>

      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line-light bg-whip/90 px-4 py-2.5 backdrop-blur lg:hidden">
        <button type="button" onClick={() => setMenu(true)} aria-label="Open menu" aria-expanded={menu}
          className="grid size-10 place-items-center rounded-xl transition hover:bg-clay/5">
          <Icon d="M4 7h16M4 12h16M4 17h10" />
        </button>
        <img src="/brand/logo-wide-on-light.svg" alt="Nitecap" className="h-6" />
        {!!stats?.statuses.new && (
          <button type="button" onClick={() => go('orders', 'new')}
            className="ml-auto rounded-full bg-sun px-3 py-1.5 text-[13px] font-semibold tabular-nums">
            {stats.statuses.new} new
          </button>
        )}
      </header>

      <main className="px-[clamp(16px,3.2vw,44px)] pt-6 pb-20 lg:pt-10">
        <div className="mx-auto max-w-[1160px]">
          {error && <p role="alert" className="mb-5 rounded-2xl bg-[#e5484d]/12 px-5 py-3.5 text-[15px] text-[#9b1c1f]">{error}</p>}
          {view === 'overview'
            ? <Overview stats={stats} range={range} onRange={setRange} onOrders={() => go('orders', 'new')} />
            : <Orders filter={filter} list={list} q={q} onSearch={v => { setQ(v); setPage(1); }}
                counts={stats?.statuses} onFilter={f => go('orders', f)} page={page} onPage={setPage} onOpen={setOpen} />}
        </div>
      </main>

      {open && <OrderDrawer order={open} onClose={() => setOpen(null)} onStatus={changeStatus} />}
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-clay px-5 py-3 text-sm text-whip shadow-[0_14px_40px_rgb(0_0_0/30%)] lg:ml-[132px]">{toast}</div>
      )}
    </div>
  );
}

/* ================= shell ================= */

function Icon({ d, className = 'size-5' }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICON = {
  overview: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  all: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  signOut: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
};

function Sidebar({ view, filter, counts, me, onGo, onSignOut }: {
  view: View; filter: Filter; counts?: Record<Status, number>; me: Session;
  onGo: (v: View, f?: Filter) => void; onSignOut: () => void;
}) {
  const item = (active: boolean) =>
    `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] transition ${active ? 'bg-whip/12 text-whip' : 'text-whip-dim hover:bg-whip/6 hover:text-whip'}`;
  return (
    <nav aria-label="Dashboard" className="flex h-full flex-col bg-clay text-whip">
      <div className="px-6 pt-7 pb-8">
        <img src="/brand/logo-wide-on-dark.svg" alt="Nitecap" className="h-7" />
      </div>

      <div className="flex-1 overflow-y-auto px-3">
        <button type="button" onClick={() => onGo('overview')} aria-current={view === 'overview' ? 'page' : undefined} className={item(view === 'overview')}>
          <Icon d={ICON.overview} /> Overview
        </button>

        <p className="px-3 pt-7 pb-2 text-[11px] font-semibold tracking-[.14em] text-whip-dim uppercase">Orders</p>
        <ul className="space-y-0.5">
          {FILTERS.map(f => {
            const active = view === 'orders' && filter === f.id;
            const count = f.id === 'all' || f.id === 'unpaid' ? null : counts?.[f.id];
            return (
              <li key={f.id}>
                <button type="button" onClick={() => onGo('orders', f.id)} aria-current={active ? 'page' : undefined} className={item(active)}>
                  {f.dot
                    ? <span className="grid size-5 place-items-center" aria-hidden="true"><i className="size-2 rounded-full" style={{ background: f.dot }} /></span>
                    : <Icon d={ICON.all} />}
                  <span className="flex-1">{f.label}</span>
                  {count != null && count > 0 && (
                    <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums ${f.id === 'new' ? 'bg-sun text-clay' : 'text-whip-dim'}`}>{count}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex items-center gap-3 border-t border-line-dark px-5 py-4">
        <span className="grid size-9 flex-none place-items-center rounded-full bg-whip/12 text-[14px] font-semibold uppercase" aria-hidden="true">{me.username[0]}</span>
        <span className="min-w-0 flex-1 truncate text-[14px]">{me.username}</span>
        <button type="button" onClick={onSignOut} aria-label="Sign out" title="Sign out"
          className="grid size-9 place-items-center rounded-xl text-whip-dim transition hover:bg-whip/8 hover:text-whip">
          <Icon d={ICON.signOut} />
        </button>
      </div>
    </nav>
  );
}

/** The sidebar as a slide-in panel on phones and tablets. */
function MobileMenu({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [open, onClose]);
  return (
    <div className={`fixed inset-0 z-40 lg:hidden ${open ? '' : 'pointer-events-none'}`} inert={!open}>
      <div onClick={onClose} aria-hidden="true"
        className={`absolute inset-0 bg-clay/45 backdrop-blur-[2px] transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} />
      <div role="dialog" aria-modal="true" aria-label="Menu"
        className={`absolute inset-y-0 left-0 w-[min(288px,86vw)] transition-[translate,box-shadow] duration-300 ease-out ${open ? 'translate-x-0 shadow-[30px_0_60px_rgb(0_0_0/25%)]' : '-translate-x-full'}`}>
        {children}
      </div>
    </div>
  );
}

/* ================= overview ================= */

function Overview({ stats, range, onRange, onOrders }: { stats: Stats | null; range: Range; onRange: (r: Range) => void; onOrders: () => void }) {
  const t = stats?.totals, prev = stats?.previous;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[clamp(30px,3.2vw,40px)] leading-none">Overview</h1>
        <div role="radiogroup" aria-label="Date range"
          className="grid w-full grid-cols-4 rounded-full bg-whip-light p-1 shadow-[inset_0_0_0_1px_var(--line-light)] sm:inline-grid sm:w-auto">
          {RANGES.map(r => (
            <button key={r.id} type="button" role="radio" aria-checked={range === r.id} onClick={() => onRange(r.id)}
              className={`rounded-full px-3.5 py-1.5 text-sm whitespace-nowrap transition ${range === r.id ? 'bg-clay text-whip' : 'text-clay-soft hover:text-clay'}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <button type="button" onClick={onOrders}
          className="col-span-2 rounded-[20px] bg-clay p-5 text-left text-whip transition hover:bg-clay-2 xl:col-span-1">
          <span className="text-[13px] text-whip-dim">To deliver</span>
          <b className="serif mt-1 block text-[44px] leading-none tabular-nums">{stats?.to_deliver ?? '–'}</b>
          <span className="mt-2 block text-[13px] text-whip-dim">
            {stats ? `${stats.statuses.new} new · ${stats.statuses.out_for_delivery} on the way` : ' '}
          </span>
        </button>
        <Tile label="Revenue" value={t ? naira(t.revenue) : '–'} now={t?.revenue} before={prev?.revenue} hint={t ? `incl. ${naira(t.delivery)} delivery` : ''} />
        <Tile label="Orders" value={t ? String(t.orders) : '–'} now={t?.orders} before={prev?.orders} />
        <Tile label="Cans sold" value={t ? t.cans.toLocaleString() : '–'} now={t?.cans} before={prev?.cans} />
        <Tile label="Average order" value={t ? naira(t.average) : '–'} now={t?.average} before={prev?.average} />
      </section>

      <section className={`${card} mt-3 p-5`}>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 className="text-[20px]">Revenue</h2>
          <span className="text-[13px] text-clay-soft">{stats?.series.unit === 'month' ? 'per month' : 'per day'} · paid orders</span>
        </div>
        {stats ? <RevenueChart series={stats.series} /> : <div className="h-[248px] animate-pulse rounded-xl bg-clay/5" />}
      </section>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <section className={`${card} p-5`}>
          <h2 className="mb-4 text-[20px]">Best sellers</h2>
          {stats && (stats.products.length
            ? <BarList rows={stats.products.slice(0, 6).map(p => ({ key: p.id, label: p.name, value: p.quantity, detail: `${p.quantity} sold · ${nairaShort(p.revenue)}`, image: imageFor(p.id), tint: tintFor(p.id) }))} />
            : <Empty>No sales in this period yet.</Empty>)}
        </section>
        <section className={`${card} p-5`}>
          <h2 className="mb-4 text-[20px]">Delivery areas</h2>
          {stats && (stats.zones.length
            ? <BarList rows={stats.zones.map(z => ({ key: z.label, label: z.label.split(' — ')[0], value: z.orders, detail: `${z.orders} ${z.orders === 1 ? 'order' : 'orders'}` }))} />
            : <Empty>No deliveries in this period yet.</Empty>)}
        </section>
      </div>
    </>
  );
}

/* ================= orders ================= */

function Orders({ filter, list, q, onSearch, counts, onFilter, page, onPage, onOpen }: {
  filter: Filter; list: OrderPage | null; q: string; onSearch: (q: string) => void;
  counts?: Record<Status, number>; onFilter: (f: Filter) => void;
  page: number; onPage: (p: number) => void; onOpen: (o: AdminOrder) => void;
}) {
  const current = FILTERS.find(f => f.id === filter)!;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(30px,3.2vw,40px)] leading-none">{current.title}</h1>
          <p className="mt-2 min-h-[20px] text-[14px] text-clay-soft">
            {list ? `${list.total} ${list.total === 1 ? 'order' : 'orders'}${filter === 'unpaid' ? ' · started checkout but didn’t pay' : ''}` : ''}
          </p>
        </div>
        <label className="relative w-full sm:w-[300px]">
          <span className="sr-only">Search orders</span>
          <Icon d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-clay-soft" />
          <input type="search" value={q} onChange={e => onSearch(e.target.value)} placeholder="Name, phone, email, address"
            className="w-full rounded-full bg-whip-light py-2.5 pr-4 pl-10 text-[15px] shadow-[inset_0_0_0_1px_var(--line-light)] focus:shadow-[inset_0_0_0_2px_var(--clay)] focus:outline-none" />
        </label>
      </div>

      {/* on phones the filters are also here, so switching doesn't need the menu */}
      <div role="tablist" aria-label="Filter orders" className="-mx-[clamp(16px,3.2vw,44px)] mb-4 flex gap-2 overflow-x-auto px-[clamp(16px,3.2vw,44px)] pb-1 [scrollbar-width:none] lg:hidden">
        {FILTERS.map(f => {
          const count = f.id === 'all' || f.id === 'unpaid' ? null : counts?.[f.id];
          const on = filter === f.id;
          return (
            <button key={f.id} type="button" role="tab" aria-selected={on} onClick={() => onFilter(f.id)}
              className={`flex-none rounded-full px-4 py-2 text-sm transition ${on ? 'bg-clay text-whip' : 'bg-whip-light shadow-[inset_0_0_0_1px_var(--line-light)]'}`}>
              {f.label}{count ? <span className={`ml-1.5 tabular-nums ${on ? 'text-whip-dim' : 'text-clay-soft'}`}>{count}</span> : null}
            </button>
          );
        })}
      </div>

      {list === null ? <div className={`${card} h-48 animate-pulse`} /> : list.orders.length === 0 ? (
        <div className={`${card} px-5 py-14 text-center text-clay-soft`}>{q ? `No orders match “${q}”.` : current.empty}</div>
      ) : (
        <OrderList orders={list.orders} onOpen={onOpen} />
      )}

      {list && list.pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pages">
          <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-full px-4 py-2 shadow-[inset_0_0_0_1px_var(--line-light)] transition hover:bg-clay/5 disabled:opacity-40">← Newer</button>
          <span className="text-clay-soft">Page {list.page} of {list.pages}</span>
          <button type="button" disabled={page >= list.pages} onClick={() => onPage(page + 1)} className="rounded-full px-4 py-2 shadow-[inset_0_0_0_1px_var(--line-light)] transition hover:bg-clay/5 disabled:opacity-40">Older →</button>
        </nav>
      )}
    </>
  );
}

/* ================= pieces ================= */

function Tile({ label, value, now, before, hint }: { label: string; value: string; now?: number; before?: number; hint?: string }) {
  let delta: ReactNode = null;
  if (now !== undefined && before !== undefined) {
    if (before > 0) {
      const pct = Math.round(((now - before) / before) * 100);
      delta = (
        <span className={pct > 0 ? 'text-[#1a7f4b]' : pct < 0 ? 'text-[#b42318]' : 'text-clay-soft'}>
          <span aria-hidden="true">{pct > 0 ? '▲' : pct < 0 ? '▼' : '•'}</span> {Math.abs(pct)}%<span className="text-clay-soft"> vs previous</span>
        </span>
      );
    }
  }
  return (
    <div className={`${card} @container p-5`}>
      <span className="text-[13px] text-clay-soft">{label}</span>
      <b className="serif mt-1 block truncate text-[min(32px,16cqi)] leading-tight tabular-nums" title={value}>{value}</b>
      <span className="mt-1.5 block min-h-[18px] text-[12px]">{delta ?? <span className="text-clay-soft">{hint}</span>}</span>
    </div>
  );
}

/** Horizontal bars, one hue: the label says what it is, the bar says how much. */
function BarList({ rows }: { rows: { key: string; label: string; value: number; detail: string; image?: string; tint?: string }[] }) {
  const max = Math.max(...rows.map(r => r.value), 1);
  return (
    <ul className="space-y-3">
      {rows.map(r => (
        <li key={r.key} className="flex items-center gap-3">
          {r.image && (
            <span className="size-9 flex-none overflow-hidden rounded-lg" style={{ background: r.tint }}>
              <img src={r.image} alt="" className="size-full object-cover" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-baseline justify-between gap-2 text-[14px]">
              <span className="truncate">{r.label}</span>
              <span className="flex-none text-[12px] text-clay-soft tabular-nums">{r.detail}</span>
            </div>
            <div className="h-2 rounded-full bg-clay/8">
              <div className="h-full rounded-full bg-clay/80" style={{ width: `${(r.value / max) * 100}%` }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

const PILL: Record<Status | 'unpaid', string> = {
  new: 'bg-[#fbda68]/60 text-[#5c4300]',
  out_for_delivery: 'bg-[#d6e4ff] text-[#1d3d8f]',
  delivered: 'bg-[#d3f0de] text-[#14532d]',
  cancelled: 'bg-clay/8 text-clay-soft',
  unpaid: 'bg-[#ffe1d6] text-[#8a2c0d]',
};
function StatusPill({ status }: { status: Status | 'unpaid' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap ${PILL[status]}`}>
      <i className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {status === 'unpaid' ? 'Unpaid' : STATUS_LABEL[status]}
    </span>
  );
}
const pillFor = (o: AdminOrder) => (o.payment_status === 'paid' ? o.status : 'unpaid');
const itemsLine = (o: AdminOrder) => o.items.map(i => `${i.name} ×${i.quantity}`).join(', ');

function OrderList({ orders, onOpen }: { orders: AdminOrder[]; onOpen: (o: AdminOrder) => void }) {
  return (
    <div className={`${card} overflow-hidden`}>
      {/* desktop table */}
      <table className="hidden w-full text-left text-[14px] md:table">
        <thead className="text-[12px] text-clay-soft">
          <tr className="border-b border-line-light">
            <th className="px-5 py-3 font-medium">Placed</th><th className="py-3 font-medium">Customer</th><th className="py-3 font-medium">Items</th>
            <th className="hidden py-3 font-medium xl:table-cell">Delivery</th><th className="py-3 text-right font-medium">Total</th><th className="px-5 py-3 text-right font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map(o => (
            <tr key={o.reference} onClick={() => onOpen(o)} className="cursor-pointer border-b border-line-light transition last:border-0 hover:bg-clay/[.035]">
              <td className="px-5 py-3.5 whitespace-nowrap text-clay-soft">{when(o.created_at)}</td>
              <td className="py-3.5 pr-4">
                <button type="button" className="text-left font-semibold hover:underline" onClick={e => { e.stopPropagation(); onOpen(o); }}>{o.customer.name}</button>
                <span className="block text-[12px] text-clay-soft">{o.customer.phone}</span>
              </td>
              <td className="max-w-[260px] py-3.5 pr-4"><span className="line-clamp-2">{itemsLine(o)}</span><span className="text-[12px] text-clay-soft">{o.cans} cans</span></td>
              <td className="hidden max-w-[220px] py-3.5 pr-4 xl:table-cell">
                <span className="block truncate">{o.fulfilment.label.split(' — ')[0]}</span>
                <span className="block truncate text-[12px] text-clay-soft">{o.schedule ?? 'As soon as possible'}</span>
              </td>
              <td className="py-3.5 text-right font-semibold whitespace-nowrap tabular-nums">{naira(o.amount)}</td>
              <td className="px-5 py-3.5 text-right"><StatusPill status={pillFor(o)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {/* phone cards */}
      <ul className="divide-y divide-line-light md:hidden">
        {orders.map(o => (
          <li key={o.reference}>
            <button type="button" onClick={() => onOpen(o)} className="block w-full px-4 py-3.5 text-left active:bg-clay/5">
              <div className="flex items-center justify-between gap-3">
                <b className="truncate">{o.customer.name}</b>
                <span className="flex-none font-semibold tabular-nums">{naira(o.amount)}</span>
              </div>
              <p className="mt-0.5 line-clamp-1 text-[13px] text-clay-soft">{itemsLine(o)}</p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="truncate text-[12px] text-clay-soft">{when(o.created_at)} · {o.fulfilment.label.split(' — ')[0]}</span>
                <StatusPill status={pillFor(o)} />
              </div>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** "0803 123 4567" / "+234 803…" → "2348031234567" for wa.me */
function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('234')) return d;
  if (d.startsWith('0')) return '234' + d.slice(1);
  return d;
}

const label = 'mb-3 font-sans text-[12px] font-semibold tracking-[.08em] text-clay-soft uppercase';
const WhatsAppGlyph = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" className="size-[20px]" aria-hidden="true">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
  </svg>
);
const DRAWER_ICON = {
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  mail: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l9 6 9-6',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  arrow: 'M7 17L17 7M8 7h9v9',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  check: 'M5 12.5l4.5 4.5L19 7',
  close: 'M6 6l12 12M18 6L6 18',
};

function OrderDrawer({ order: o, onClose, onStatus }: { order: AdminOrder; onClose: () => void; onStatus: (o: AdminOrder, s: Status) => Promise<void> }) {
  const [busy, setBusy] = useState<Status | null>(null);
  const [err, setErr] = useState('');
  const [copied, setCopied] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    panel.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = ''; };
  }, [onClose]);
  const paid = o.payment_status === 'paid';
  const first = o.customer.name.split(' ')[0];
  const zone = o.fulfilment.label.split(' — ')[0];
  const set = async (s: Status) => {
    setBusy(s); setErr('');
    try { await onStatus(o, s); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(o.reference); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  };
  const message = paid
    ? `Hi ${first}, it's Nitecap! About your order:`
    : `Hi ${first}, it's Nitecap! We saw you started an order but the payment didn't go through. Can we help?`;
  const contacts = [
    { href: `tel:${o.customer.phone.replace(/\s/g, '')}`, label: `Call ${first}`, icon: <Icon d={DRAWER_ICON.phone} className="size-[19px]" />, tone: 'bg-clay text-whip hover:bg-clay-2' },
    { href: `https://wa.me/${waNumber(o.customer.phone)}?text=${encodeURIComponent(message)}`, label: `WhatsApp ${first}`, icon: <WhatsAppGlyph />, tone: 'bg-[#25d366] text-white hover:bg-[#1fb857]', external: true },
    { href: `mailto:${o.customer.email}`, label: `Email ${first}`, icon: <Icon d={DRAWER_ICON.mail} className="size-[19px]" />, tone: 'bg-whip text-clay shadow-[inset_0_0_0_1px_var(--line-light)] hover:bg-clay/5' },
  ];

  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-clay/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="drawer-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-[460px] flex-col bg-whip shadow-[-30px_0_60px_rgb(0_0_0/25%)] outline-none">

        <header className="flex items-start gap-3 px-5 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <h2 id="drawer-title" className="truncate text-[26px] leading-tight">{o.customer.name}</h2>
            <p className="mt-1 text-[13px] text-clay-soft">Placed {when(o.created_at)} · <b className="font-semibold text-clay tabular-nums">{naira(o.amount)}</b></p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="grid size-10 flex-none place-items-center rounded-full text-clay-soft transition hover:bg-clay/6 hover:text-clay">
            <Icon d={DRAWER_ICON.close} />
          </button>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 pb-6">
          {paid ? (
            <section aria-label="Status" className="pb-2">
              <StatusSelect value={o.status} busy={busy !== null} onChange={set} />
              {err && <p role="alert" className="mt-2 text-sm text-[#b42318]">{err}</p>}
            </section>
          ) : (
            <p className="rounded-2xl bg-[#ffe1d6] px-4 py-3 text-sm text-[#8a2c0d]">
              {first} started checkout but didn't finish paying. Nothing to deliver unless they pay.
            </p>
          )}

          <section aria-label="Contact" className={`${card} flex items-center gap-3 p-4`}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold tabular-nums">{o.customer.phone}</p>
              <p className="truncate text-[13px] text-clay-soft">{o.customer.email}</p>
            </div>
            <div className="flex flex-none gap-2">
              {contacts.map(c => (
                <a key={c.label} href={c.href} aria-label={c.label} title={c.label}
                  {...(c.external ? { target: '_blank', rel: 'noreferrer' } : {})}
                  className={`grid size-11 place-items-center rounded-full transition active:scale-95 ${c.tone}`}>
                  {c.icon}
                </a>
              ))}
            </div>
          </section>

          <section className={`${card} p-4`}>
            <h3 className={label}>{o.address ? 'Deliver to' : 'Fulfilment'}</h3>
            <div className="flex gap-3">
              <span className="grid size-9 flex-none place-items-center rounded-full bg-clay/6"><Icon d={DRAWER_ICON.pin} className="size-[18px]" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] leading-snug">{o.address || zone}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[12px]">
                  {o.address && <span className="rounded-full bg-clay/6 px-2.5 py-1">{zone}</span>}
                  <span className="inline-flex items-center gap-1 rounded-full bg-clay/6 px-2.5 py-1">
                    <Icon d={DRAWER_ICON.clock} className="size-3.5" />{o.schedule ?? 'As soon as possible'}
                  </span>
                </div>
              </div>
            </div>
            {o.address && (
              <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`}
                className="mt-3.5 flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-[14px] font-semibold shadow-[inset_0_0_0_1px_var(--line-light)] transition hover:bg-clay/5">
                Open in Google Maps <Icon d={DRAWER_ICON.arrow} className="size-4" />
              </a>
            )}
          </section>

          <section className={`${card} p-4`}>
            <h3 className={label}>{o.cans} {o.cans === 1 ? 'can' : 'cans'}</h3>
            <ul className="space-y-3">
              {o.items.map(i => (
                <li key={i.id} className="flex items-center gap-3">
                  <span className="size-11 flex-none overflow-hidden rounded-xl" style={{ background: tintFor(i.id) }}>
                    {imageFor(i.id) && <img src={imageFor(i.id)} alt="" className="size-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{i.name}</span>
                    <span className="block text-[12px] text-clay-soft tabular-nums">{i.quantity} × {naira(i.unit_price)}</span>
                  </span>
                  <span className="text-[15px] tabular-nums">{naira(i.unit_price * i.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-4 space-y-2 border-t border-line-light pt-3.5 text-[14px]">
              <div className="flex justify-between"><dt className="text-clay-soft">Delivery</dt><dd className="tabular-nums">{naira(o.fulfilment.fee)}</dd></div>
              <div className="flex items-baseline justify-between"><dt className="font-semibold">Total</dt><dd className="serif text-[22px] tabular-nums">{naira(o.amount)}</dd></div>
              {o.charged_amount != null && o.charged_amount !== o.amount && (
                <div className="flex justify-between text-[12px] text-clay-soft"><dt>Charged incl. Paystack fee</dt><dd className="tabular-nums">{naira(o.charged_amount)}</dd></div>
              )}
            </dl>
          </section>

          {o.notes && (
            <section className="rounded-[20px] bg-sun/35 p-4">
              <h3 className={`${label} !mb-1.5`}>Note from {first}</h3>
              <p className="text-[15px] whitespace-pre-wrap">{o.notes}</p>
            </section>
          )}

          <dl className="space-y-1.5 px-1 pt-2 text-[12px] text-clay-soft">
            <div className="flex justify-between gap-3"><dt>Payment</dt><dd>{paid && o.paid_at ? `Paid ${when(o.paid_at)}` : 'Not paid'}</dd></div>
            <div className="flex items-center justify-between gap-3">
              <dt>Reference</dt>
              <dd className="min-w-0">
                <button type="button" onClick={copy} title="Copy reference"
                  className="flex max-w-full items-center gap-1.5 rounded-md px-1 py-0.5 font-mono transition hover:bg-clay/6 hover:text-clay">
                  <span className="truncate">{o.reference}</span>
                  <Icon d={copied ? DRAWER_ICON.check : DRAWER_ICON.copy} className="size-3.5 flex-none" />
                  <span className="sr-only" aria-live="polite">{copied ? 'Copied' : ''}</span>
                </button>
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

/** Light listbox for an order's status: the trigger shows the current pill, the menu lists the others. */
function StatusSelect({ value, busy, onChange }: { value: Status; busy: boolean; onChange: (s: Status) => void }) {
  const options = Object.keys(STATUS_LABEL) as Status[];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, options.indexOf(value)));
    list.current?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => { setOpen(false); button.current?.focus(); };
  const pick = (s: Status) => { close(); if (s !== value) onChange(s); };
  const onKey = (e: ReactKeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive(a => Math.min(options.length - 1, a + 1)),
      ArrowUp: () => setActive(a => Math.max(0, a - 1)),
      Home: () => setActive(0),
      End: () => setActive(options.length - 1),
      Enter: () => pick(options[active]),
      ' ': () => pick(options[active]),
      Escape: close, // only the menu, not the whole drawer
      Tab: () => setOpen(false),
    };
    if (!keys[e.key]) return;
    if (e.key !== 'Tab') { e.preventDefault(); e.nativeEvent.stopPropagation(); }
    keys[e.key]();
  };

  return (
    <div ref={root} className="relative">
      <span id={`${id}-label`} className="mb-1.5 block text-[13px] text-clay-soft">Status</span>
      <button ref={button} type="button" disabled={busy} aria-haspopup="listbox" aria-expanded={open} aria-labelledby={`${id}-label ${id}-value`}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); } }}
        className="flex w-full items-center gap-3 rounded-xl bg-whip-light px-3.5 py-3 text-left shadow-[inset_0_0_0_1px_var(--line-light)] transition hover:shadow-[inset_0_0_0_1px_var(--clay-soft)] focus-visible:shadow-[inset_0_0_0_2px_var(--clay)] focus-visible:outline-none aria-expanded:shadow-[inset_0_0_0_2px_var(--clay)] disabled:opacity-60">
        <span id={`${id}-value`}><StatusPill status={value} /></span>
        <span className="ml-auto text-[13px] text-clay-soft">{busy ? 'Saving…' : 'Change'}</span>
        <svg className={`size-4 flex-none text-clay-soft transition-transform ${open ? 'rotate-180' : ''}`} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul ref={list} role="listbox" tabIndex={-1} aria-labelledby={`${id}-label`} aria-activedescendant={`${id}-${active}`} onKeyDown={onKey}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-10 origin-top animate-[pop_.18s_cubic-bezier(.2,.9,.3,1.2)] rounded-2xl bg-whip-light p-1.5 shadow-[0_0_0_1px_var(--line-light),0_18px_40px_rgb(31_40_55/18%)] outline-none">
          {options.map((s, i) => (
            <li key={s} id={`${id}-${i}`} role="option" aria-selected={s === value}
              onPointerMove={() => setActive(i)} onClick={() => pick(s)}
              className={`flex cursor-pointer items-center gap-3 rounded-[10px] px-2.5 py-2 ${i === active ? 'bg-clay/[.06]' : ''}`}>
              <StatusPill status={s} />
              {s === value && (
                <svg className="ml-auto size-4 text-clay" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-clay-soft">{children}</p>;
}
