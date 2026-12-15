import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Split, Lite } from '../components/Split';
import { BUNDLE_TINT, PRICE_NAIRA, bundleById, flavourById, whatsapp } from '../data/site';
import { DatePicker, Select } from '../features/checkout/Pickers';
import { OrderSuccess } from '../features/checkout/OrderSuccess';
import { AddressField } from '../features/checkout/AddressField';
import { useCheckout, type Product, type ScheduleConfig } from '../features/checkout/useCheckout';
import { useTitle } from '../hooks/useTitle';
import { money } from '../lib/api';

const field = 'mt-3.5 block [&>span]:mb-1.5 [&>span]:block [&>span]:text-[13px] [&>span]:text-whip-dim';
const input =
  'w-full rounded-xl bg-whip/10 px-[15px] py-[13px] text-[15px] text-whip shadow-[inset_0_0_0_1px_var(--line-dark)] ' +
  'transition placeholder:text-whip/40 focus:bg-whip/15 focus:shadow-[inset_0_0_0_2px_var(--whip)] focus:outline-none';

export default function Order() {
  useTitle('Order — Nitecap', 'Order Nitecap online and pay securely with Paystack. Cocktails ₦6,000 a can, mocktail ₦5,000, delivery across Nigeria from ₦3,500.');
  const co = useCheckout();
  const [when, setWhen] = useState<'asap' | 'scheduled'>('asap');
  const mobile = useMediaQuery('(max-width: 900px)');
  const [drawer, setDrawer] = useState(false);
  const drawerOpen = mobile && drawer;
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  // mobile basket: a panel that slides in from the right; lock the page behind it
  useEffect(() => {
    if (!drawerOpen) return;
    document.body.style.overflow = 'hidden';
    heading.current?.focus({ preventScroll: true });
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    document.addEventListener('keydown', esc);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', esc); };
  }, [drawerOpen]);
  const closeDrawer = () => { setDrawer(false); opener.current?.focus({ preventScroll: true }); };

  // back from Paystack (or a resumed payment): show the basket so the status is visible
  const hasPending = !!co.pending;
  useEffect(() => { if (hasPending) setDrawer(true); }, [hasPending]);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? '');
    co.submit({
      name: get('name'), email: get('email'), phone: get('phone'), fulfilment_id: get('fulfilment_id'),
      address: [get('address_unit'), get('address')].map(v => v.trim()).filter(Boolean).join(', '), notes: get('notes'), age_confirmed: data.get('age_confirmed') === 'on',
      schedule: when === 'scheduled' ? { date: get('delivery_date'), window: get('delivery_window') } : null,
      whenLabel: when === 'scheduled' ? scheduleLabel(get('delivery_date'), get('delivery_window'), co.schedule) : undefined,
    });
  };

  const lines = co.products.filter(p => co.cart[p.id]);
  const showBar = (co.count > 0 || !!co.pending) && !drawerOpen;

  return (
    <div className="bg-whip text-clay">
      <section className="page-hero on-light !border-b-0 !pb-[clamp(30px,4vw,50px)]" aria-labelledby="ph">
        <Split as="h1" id="ph">Ready when <Lite>you are.</Lite></Split>
        <p className="lede" data-reveal style={{ '--d': 0.3 } as CSSProperties}>
          Pick your cans, tell us where to bring them, and pay securely with Paystack. Cocktails are ₦6,000 a can, the mocktail ₦5,000, and delivery starts at ₦3,500 depending on where you are.
        </p>
        <ol className="order-steps mt-[30px]" data-reveal style={{ '--d': 0.4 } as CSSProperties}>
          <li>Pick your flavours</li><li>Pay with Paystack</li><li>We deliver to you</li>
        </ol>
      </section>

      {(co.availability.kind === 'disabled' || co.availability.kind === 'error') && (
        <p role="status" className="mx-gutter mb-6 rounded-2xl bg-[color-mix(in_srgb,var(--color-sun)_45%,var(--whip))] px-5 py-4 text-[15px] leading-normal [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-[3px]">
          {co.availability.kind === 'disabled'
            ? <>Online payments are being switched on. Build your basket below, or <a href={whatsapp()}>order on WhatsApp</a> in the meantime.</>
            : <>Online checkout is unavailable right now. <a href={whatsapp()}>Order on WhatsApp</a> or email hi@nitecapcocktail.com.</>}
        </p>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-[clamp(20px,3vw,44px)] px-gutter pb-[clamp(80px,10vw,140px)] min-[901px]:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        {/* min-w-0: the swipeable bundle row must scroll, not stretch the page */}
        <section aria-labelledby="menu-heading" className="min-w-0">
          <h2 id="menu-heading" className="mb-[22px] text-[clamp(26px,2.6vw,36px)]">Pick your cans</h2>
          <div className="grid grid-cols-2 gap-[clamp(10px,1.6vw,22px)] min-[901px]:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
            {co.products.filter(p => p.kind !== 'Bundle').map((p, i) => (
              <ProductCard
                key={p.id} product={p} index={i} quantity={co.cart[p.id] || 0}
                disabled={co.locked || co.busy}
                bump={co.bumped?.id === p.id ? co.bumped.n : 0}
                onChange={n => co.setQuantity(p.id, n)}
              />
            ))}
          </div>
          <Bundles
            products={co.products.filter(p => p.kind === 'Bundle')} cart={co.cart} disabled={co.locked || co.busy}
            bumped={co.bumped} onChange={co.setQuantity}
          />
        </section>

        {/* mobile: dim the page behind the basket panel */}
        <div
          aria-hidden="true"
          onClick={closeDrawer}
          className={`fixed inset-0 z-[125] bg-clay/50 backdrop-blur-[2px] transition-opacity duration-500 min-[901px]:hidden ${drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        />
        <aside
          id="basket" aria-labelledby="basket-heading"
          role={mobile ? 'dialog' : undefined}
          aria-modal={mobile ? drawerOpen : undefined}
          inert={mobile && !drawerOpen}
          className={
            'bg-clay text-whip ' +
            // desktop: sticky card beside the cans
            'min-[901px]:sticky min-[901px]:top-[100px] min-[901px]:rounded-brand min-[901px]:p-[clamp(22px,2.2vw,32px)] min-[901px]:shadow-[0_40px_80px_-40px_color-mix(in_srgb,var(--clay)_60%,transparent)] ' +
            // mobile: full-height panel that slides in from the right
            'max-[900px]:fixed max-[900px]:inset-y-0 max-[900px]:right-0 max-[900px]:z-[130] max-[900px]:w-full max-[900px]:max-w-[480px] max-[900px]:overflow-y-auto max-[900px]:overscroll-contain max-[900px]:px-5 max-[900px]:pt-4 max-[900px]:pb-10 ' +
            'max-[900px]:transition-[translate,box-shadow] max-[900px]:duration-[650ms] max-[900px]:ease-[cubic-bezier(.16,1,.3,1)] ' +
            // shadow only while open, or it bleeds onto the page from off-screen
            (drawerOpen ? 'max-[900px]:translate-x-0 max-[900px]:shadow-[-30px_0_60px_rgb(0_0_0/30%)]' : 'max-[900px]:translate-x-full')
          }
        >
          {/* mobile header: back to the cans */}
          <div className="sticky top-0 z-10 -mx-5 mb-2 flex items-center gap-3 bg-clay px-5 py-2 min-[901px]:hidden">
            <button type="button" onClick={closeDrawer} className="grid size-11 place-items-center rounded-full shadow-[inset_0_0_0_1.5px_var(--line-dark)]" aria-label="Back to the cans">
              <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
            <span className="text-sm text-whip-dim">Keep shopping</span>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="basket-heading" ref={heading} tabIndex={-1} className="mb-[18px] text-[clamp(26px,2.6vw,36px)] focus:outline-none">Your basket</h2>
            <span className="caps text-[13px] tracking-[.1em] text-whip-dim">{co.count} cans</span>
          </div>

          <ul>
            {lines.length === 0 && <li className="border-b border-line-dark py-3 text-[15px] text-whip-dim">Your basket is waiting. Tap a can to add it.</li>}
            {lines.map(p => (
              <li key={p.id} className="co-line flex justify-between gap-3.5 border-b border-line-dark py-3 text-[15px]">
                <i className="mt-1.5 size-2.5 flex-none rounded-full" style={{ background: flavourById(p.id)?.tint ?? BUNDLE_TINT }} />
                <span className="flex-1">{p.name} × {co.cart[p.id]}</span>
                <span>{money(co.cart[p.id] * p.price)}</span>
              </li>
            ))}
          </ul>

          <dl className="mt-[18px] mb-[26px] text-[15px] text-whip-dim [&>div]:my-2 [&>div]:flex [&>div]:justify-between">
            <div><dt>Subtotal</dt><dd>{money(co.subtotal)}</dd></div>
            <div><dt>Delivery</dt><dd>{co.option ? money(co.fee) : 'Choose area'}</dd></div>
            <div className="serif !mt-3.5 border-t border-line-dark pt-3.5 text-[28px] font-semibold text-whip"><dt>Total</dt><dd>{money(co.total)}</dd></div>
          </dl>

          <form onSubmit={onSubmit} onInput={co.touchForm}>
            <fieldset disabled={co.locked} className="min-w-0 disabled:opacity-60">
              <legend className="serif mb-2 text-[22px] font-semibold">Your details</legend>
              <label className={field}><span>Full name</span><input className={input} name="name" autoComplete="name" minLength={2} maxLength={120} required /></label>
              <label className={field}><span>Email</span><input className={input} name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <label className={field}><span>Phone number</span><input className={input} name="phone" type="tel" autoComplete="tel" maxLength={30} required /></label>
              {co.fulfilment.length > 1 ? (
                <>
                  <Select
                    className={field} label="Delivery area" name="fulfilment_id" required placeholder="Choose your delivery area"
                    value={co.fulfilmentId} onChange={co.setFulfilmentId}
                    options={co.fulfilment.map(o => {
                      const [area, price] = o.label.split(' — ');
                      return { value: o.id, label: price ? area : o.label, hint: price };
                    })}
                  />
                  <small className="mt-1.5 block text-xs text-whip-dim">We deliver within Nigeria only.</small>
                </>
              ) : (
                // one option only: show it as a fact, not a choice
                <div className={field}>
                  <span>Delivery</span>
                  <p className="flex items-center gap-2.5 rounded-xl bg-whip/10 px-[15px] py-[13px] text-[15px] shadow-[inset_0_0_0_1px_var(--line-dark)]">
                    <i className="size-2 flex-none rounded-full bg-sun" aria-hidden="true" />
                    {co.option?.label ?? 'Loading…'}
                  </p>
                  <input type="hidden" name="fulfilment_id" value={co.fulfilmentId} />
                </div>
              )}
              {co.option?.requires_address !== false && (
                <>
                  <label className={field}>
                    <span>Delivery address</span>
                    <AddressField name="address" inputClass={`${input} pr-10`} required disabled={co.locked} />
                  </label>
                  <label className={field}>
                    <span>House no., flat or landmark <em className="not-italic opacity-70">(optional)</em></span>
                    <input className={input} name="address_unit" maxLength={110} placeholder="e.g. Flat 3, blue gate opposite the church" />
                  </label>
                </>
              )}
              {co.schedule && (
                <WhenPicker
                  config={co.schedule} when={when} setWhen={setWhen}
                  pickup={co.option?.requires_address === false} disabled={co.locked}
                />
              )}
              <label className={field}>
                <span>Order notes <em className="not-italic opacity-70">(optional)</em></span>
                <textarea className={`${input} min-h-[76px] resize-y`} name="notes" maxLength={600} placeholder="Anything we should know?" />
              </label>
              <label className="mt-[18px] mb-1.5 flex items-start gap-2.5 text-sm leading-snug">
                <input className="mt-px size-[18px] flex-none accent-whip" name="age_confirmed" type="checkbox" required />
                <span>I confirm that I am 18 or older.</span>
              </label>
            </fieldset>
            <p className="mt-2.5 mb-[18px] text-xs leading-relaxed text-whip-dim">Paystack's processing fee is added at checkout. You'll see the final amount before you pay.</p>
            <button className="btn btn-lg w-full [--bg:var(--whip)] [--fg:var(--clay)] [--hover-bg:var(--color-sun)]" type="submit" disabled={!co.canPay}>{co.payLabel}</button>
          </form>

          {co.status && <p role="status" aria-live="polite" className="mt-3.5 text-sm leading-relaxed break-words">{co.status}</p>}
          {co.showCheck && !co.paid && (
            <button className="btn btn-ghost mt-2.5 w-full" type="button" disabled={co.checking} onClick={co.check}>Check payment status</button>
          )}
          {co.paid && <button className="btn btn-ghost mt-2.5 w-full" type="button" onClick={co.startOver}>Start another order</button>}
          <p className="mt-[18px] text-center text-[13px] text-whip-dim">
            Ordering for an event or 1,000+ cans?{' '}
            <a className="text-whip underline underline-offset-[3px]" href={whatsapp("Hi Nitecap! I'd like to place a large order.")}>Chat with us on WhatsApp</a>
          </p>
        </aside>
      </div>

      {co.receipt && <OrderSuccess receipt={co.receipt} onDone={co.finish} />}
      {/* dev only: /order?preview=success shows the success screen without paying */}
      {import.meta.env.DEV && !co.receipt && new URLSearchParams(location.search).get('preview') === 'success' && (
        <OrderSuccess onDone={to => { location.href = to; }} receipt={{
          reference: 'NC-3f9a1c2b7d4e8f6a0b1c2d3e4f5a6b7c', amount: 3250000, charged: 3298750, email: 'you@example.com',
          delivery: 'Lagos Island — ₦5,000', when: 'Sat 19 Dec · Evening, 5pm – 9pm',
          // ?preview=success&items=mojito-mood,pine-express,… to try other orders
          items: (new URLSearchParams(location.search).get('items')?.split(',') ?? ['date-night', 'mojito-mood']).map((id, i) => {
            const p = co.products.find(x => x.id === id);
            return { id, name: p?.name ?? id, quantity: 1 + (i % 2), price: (p?.price ?? 0) * (1 + (i % 2)) };
          }),
        }} />
      )}

      {/* mobile: floating basket summary — opens the basket panel */}
      <button
        ref={opener} type="button" onClick={() => setDrawer(true)} aria-label={`Checkout: ${co.count} cans, ${money(co.total)}`}
        aria-controls="basket" aria-expanded={drawerOpen}
        className={`fixed inset-x-3 bottom-3 z-60 flex items-center gap-3.5 rounded-full bg-clay px-[18px] py-3.5 text-left text-[15px] text-whip shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--whip)_40%,transparent),0_18px_40px_rgb(0_0_0/30%)] transition-transform duration-[600ms] ease-spring min-[901px]:hidden ${showBar ? '' : 'translate-y-[140%]'}`}
      >
        <span><b className="serif text-lg">{co.count}</b> cans</span>
        <span>{money(co.total)}</span>
        <span className="ml-auto font-semibold">Checkout →</span>
      </button>
    </div>
  );
}

/** "Sat 19 Dec · Evening, 5pm – 9pm" for the success screen */
function scheduleLabel(date: string, windowId: string, config?: ScheduleConfig) {
  const day = date ? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
  const win = config?.windows.find(w => w.id === windowId)?.label ?? '';
  return [day, win].filter(Boolean).join(' · ');
}

function WhenPicker({ config, when, setWhen, pickup, disabled }: {
  config: ScheduleConfig; when: 'asap' | 'scheduled'; setWhen: (w: 'asap' | 'scheduled') => void; pickup: boolean; disabled: boolean;
}) {
  const choices = [
    { id: 'asap', title: 'As soon as possible', sub: pickup ? "We'll message you when it's ready" : 'We\'ll confirm the time with you' },
    { id: 'scheduled', title: 'Schedule it', sub: 'Pick a date & time — great for events' },
  ] as const;
  const [slot, setSlot] = useState(config.windows[0]?.id ?? '');
  return (
    <fieldset className="mt-3.5 min-w-0">
      <legend className="mb-1.5 text-[13px] text-whip-dim">{pickup ? 'When will you collect?' : 'When should we deliver?'}</legend>
      <div className="grid grid-cols-2 gap-2">
        {choices.map(c => (
          <label
            key={c.id}
            className={`cursor-pointer rounded-xl px-3.5 py-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-whip ${when === c.id ? 'bg-whip text-clay' : 'bg-whip/10 shadow-[inset_0_0_0_1px_var(--line-dark)] hover:bg-whip/15'}`}
          >
            <input className="sr-only" type="radio" name="when" value={c.id} checked={when === c.id} disabled={disabled} onChange={() => setWhen(c.id)} />
            <b className="block text-sm font-semibold">{c.title}</b>
            <span className={`mt-0.5 block text-xs leading-snug ${when === c.id ? 'text-clay-soft' : 'text-whip-dim'}`}>{c.sub}</span>
          </label>
        ))}
      </div>
      {when === 'scheduled' && (
        <div className="co-line mt-1 grid grid-cols-1">
          <DatePicker className={field} label="Date" name="delivery_date" required min={config.earliest} max={config.latest} defaultValue={config.earliest} />
          <Select
            className={field} label="Time" name="delivery_window" required
            value={slot} onChange={setSlot} options={config.windows.map(w => ({ value: w.id, label: w.label }))}
          />
        </div>
      )}
    </fieldset>
  );
}

function ProductCard({ product, index, quantity, disabled, bump, onChange }: {
  product: Product; index: number; quantity: number; disabled: boolean; bump: number; onChange: (n: number) => void;
}) {
  const flavour = flavourById(product.id);
  const tint = flavour?.tint ?? '#eec5a1';
  const card = useRef<HTMLElement>(null);

  // replay the bump animation every time a can is added
  useEffect(() => {
    const el = card.current;
    if (!bump || !el) return;
    el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump');
  }, [bump]);

  const btn = 'grid size-[34px] place-items-center rounded-full text-lg leading-none transition active:scale-[.88] disabled:cursor-not-allowed disabled:opacity-40 min-[901px]:size-10 min-[901px]:text-xl';
  const inCart = quantity > 0;

  return (
    <article
      ref={card}
      className={`co-card group relative overflow-hidden rounded-brand transition-[transform,box-shadow,background] duration-500 ease-out hover:-translate-y-1.5 ${inCart ? 'shadow-[inset_0_0_0_2px_var(--clay)]' : 'shadow-[inset_0_0_0_1px_var(--line-light)]'}`}
      style={{ '--i': index, background: `color-mix(in srgb, ${tint} ${inCart ? 75 : 42}%, var(--whip-light))` } as CSSProperties}
    >
      <div className="relative aspect-square cursor-pointer overflow-hidden" style={{ background: tint }} onClick={() => !disabled && onChange(quantity + 1)}>
        <img className="size-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.06] group-hover:-rotate-[1.5deg]" src={flavour?.image ?? `/cans/${product.image}`} alt={`Nitecap ${product.name} can`} loading="lazy" />
        <span aria-hidden="true" className={`serif absolute top-2.5 right-2.5 grid h-9 min-w-9 place-items-center rounded-full bg-clay px-2.5 text-[15px] font-semibold text-whip transition-transform duration-[450ms] ease-spring min-[901px]:top-3.5 min-[901px]:right-3.5 min-[901px]:h-11 min-[901px]:min-w-11 min-[901px]:text-lg ${inCart ? 'scale-100' : 'scale-0'}`}>
          {inCart ? `×${quantity}` : ''}
        </span>
      </div>
      <div className="px-3 pt-3 pb-3.5 min-[901px]:px-5 min-[901px]:pt-[18px] min-[901px]:pb-5">
        <span className="text-[11px] font-semibold tracking-[.14em] text-clay-soft uppercase">{product.kind}</span>
        <h3 className="mt-1.5 mb-1 text-[19px] min-[901px]:text-2xl">{product.name}</h3>
        <p className="mb-2.5 text-[13px] text-clay-soft min-[901px]:mb-4 min-[901px]:text-sm">{money(product.price)} / can</p>
        <div className="co-qty inline-flex items-center gap-1 rounded-full bg-whip-light p-1 shadow-[inset_0_0_0_1px_var(--line-light)]">
          <button type="button" className={`${btn} text-clay shadow-[inset_0_0_0_1px_var(--line-light)]`} disabled={disabled} aria-label={`Remove one ${product.name}`} onClick={() => onChange(quantity - 1)}>−</button>
          <input
            type="number" inputMode="numeric" min={0} max={1000} step={1} value={quantity} disabled={disabled}
            aria-label={`${product.name} quantity`}
            className="w-[34px] bg-transparent text-center text-[15px] font-semibold text-clay min-[901px]:w-12 min-[901px]:text-[17px]"
            onChange={e => onChange(Number(e.target.value))}
          />
          <button type="button" className={`${btn} bg-clay text-whip`} disabled={disabled} aria-label={`Add one ${product.name}`} onClick={() => onChange(quantity + 1)}>+</button>
        </div>
      </div>
    </article>
  );
}

/** Ready-made packs: a swipeable row of the poster cards, under the single cans. */
function Bundles({ products, cart, disabled, bumped, onChange }: {
  products: Product[]; cart: Record<string, number>; disabled: boolean;
  bumped: { id: string; n: number } | null; onChange: (id: string, n: number) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const onScroll = () => {
    const el = row.current;
    if (el) setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 });
  };
  const nudge = (dir: 1 | -1) => row.current?.scrollBy({ left: dir * row.current.clientWidth * 0.8, behavior: 'smooth' });
  if (!products.length) return null;
  const arrow = 'grid size-11 place-items-center rounded-full bg-clay text-whip transition hover:scale-105 disabled:opacity-25 disabled:hover:scale-100';

  return (
    <section aria-labelledby="bundles-heading" className="mt-[clamp(48px,6vw,80px)]">
      <div className="mb-[18px] flex items-end justify-between gap-4">
        <div>
          <h2 id="bundles-heading" className="text-[clamp(26px,2.6vw,36px)]">Bundles</h2>
          <p className="mt-1.5 max-w-[46ch] text-[15px] text-clay-soft">
            Swipe through to find your perfect Nitecap bundle. Flavours come mixed. Want particular ones? Tell us in the order notes.
          </p>
        </div>
        <div className="hidden flex-none gap-2 min-[901px]:flex">
          <button type="button" className={arrow} onClick={() => nudge(-1)} disabled={edge.start} aria-label="Previous bundles">←</button>
          <button type="button" className={arrow} onClick={() => nudge(1)} disabled={edge.end} aria-label="More bundles">→</button>
        </div>
      </div>
      <div
        ref={row} onScroll={onScroll}
        className="-mx-gutter flex snap-x snap-mandatory min-[901px]:mx-0 min-[901px]:scroll-px-0 min-[901px]:px-0 gap-[clamp(12px,1.6vw,22px)] overflow-x-auto scroll-px-gutter px-gutter pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {products.map((p, i) => (
          <BundleCard
            key={p.id} product={p} index={i} quantity={cart[p.id] || 0} disabled={disabled}
            bump={bumped?.id === p.id ? bumped.n : 0} onChange={n => onChange(p.id, n)}
          />
        ))}
      </div>
    </section>
  );
}

function BundleCard({ product, index, quantity, disabled, bump, onChange }: {
  product: Product; index: number; quantity: number; disabled: boolean; bump: number; onChange: (n: number) => void;
}) {
  const bundle = bundleById(product.id);
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = card.current;
    if (!bump || !el) return;
    el.classList.remove('is-bump'); void el.offsetWidth; el.classList.add('is-bump');
  }, [bump]);
  const inCart = quantity > 0;
  const perCan = Math.round(product.price / (product.cans || 1));
  // versus buying the same number of single cans
  const saving = (product.cans || 1) * PRICE_NAIRA * 100 - product.price;
  const btn = 'grid size-[38px] place-items-center rounded-full text-lg leading-none transition active:scale-[.88] disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <article
      ref={card}
      className={`co-card group relative w-[min(78vw,320px)] flex-none snap-start overflow-hidden rounded-brand bg-whip-light transition-shadow duration-500 ${inCart ? 'shadow-[inset_0_0_0_2px_var(--clay)]' : 'shadow-[inset_0_0_0_1px_var(--line-light)]'}`}
      style={{ '--i': index } as CSSProperties}
    >
      <div className="relative aspect-[4/5] cursor-pointer overflow-hidden" style={{ background: BUNDLE_TINT }} onClick={() => !disabled && onChange(quantity + 1)}>
        <img
          className="size-full object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.03]"
          src={bundle?.image ?? `/bundles/${product.image}`} loading="lazy"
          alt={`${product.name}: ${product.cans} cans of Nitecap for ${money(product.price)}`}
        />
        {saving > 0 && (
          <span className="absolute top-3 left-3 rounded-full bg-clay px-3 py-1.5 text-xs font-semibold tracking-wide text-whip">Save {money(saving)}</span>
        )}
        <span aria-hidden="true" className={`serif absolute top-3 right-3 grid h-11 min-w-11 place-items-center rounded-full bg-clay px-2.5 text-lg font-semibold text-whip transition-transform duration-[450ms] ease-spring ${inCart ? 'scale-100' : 'scale-0'}`}>
          {inCart ? `×${quantity}` : ''}
        </span>
      </div>
      <div className="flex items-end justify-between gap-3 px-4 pt-3.5 pb-4">
        <div className="min-w-0">
          <span className="text-[11px] font-semibold tracking-[.14em] text-clay-soft uppercase">{product.cans} cans · {money(perCan)} each</span>
          <h3 className="mt-1 text-[22px] leading-tight">{product.name}</h3>
          <p className="mt-0.5 text-[15px] font-semibold">{money(product.price)}</p>
          {bundle && <p className="mt-1 truncate text-[13px] text-clay-soft">{bundle.tagline}</p>}
        </div>
        {inCart ? (
          <div className="co-qty inline-flex flex-none items-center gap-1 rounded-full bg-whip p-1 shadow-[inset_0_0_0_1px_var(--line-light)]">
            <button type="button" className={`${btn} text-clay shadow-[inset_0_0_0_1px_var(--line-light)]`} disabled={disabled} aria-label={`Remove one ${product.name}`} onClick={() => onChange(quantity - 1)}>−</button>
            <span className="w-6 text-center text-[15px] font-semibold" aria-live="polite">{quantity}</span>
            <button type="button" className={`${btn} bg-clay text-whip`} disabled={disabled} aria-label={`Add one ${product.name}`} onClick={() => onChange(quantity + 1)}>+</button>
          </div>
        ) : (
          <button type="button" className="flex-none rounded-full bg-clay px-4 py-2.5 text-sm font-semibold text-whip transition active:scale-95 disabled:opacity-40" disabled={disabled} onClick={() => onChange(1)}>
            Add
          </button>
        )}
      </div>
    </article>
  );
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on(); mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}
