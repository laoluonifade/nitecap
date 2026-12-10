import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { Split, Lite } from '../components/Split';
import { flavourById, whatsapp } from '../data/site';
import { useCheckout, type Product, type ScheduleConfig } from '../features/checkout/useCheckout';
import { useTitle } from '../hooks/useTitle';
import { money } from '../lib/api';

const field = 'mt-3.5 block [&>span]:mb-1.5 [&>span]:block [&>span]:text-[13px] [&>span]:text-whip-dim';
const input =
  'w-full rounded-xl bg-whip/10 px-[15px] py-[13px] text-[15px] text-whip shadow-[inset_0_0_0_1px_var(--line-dark)] ' +
  'transition placeholder:text-whip/40 focus:bg-whip/15 focus:shadow-[inset_0_0_0_2px_var(--whip)] focus:outline-none';

export default function Order() {
  useTitle('Order — Nitecap', 'Order Nitecap online and pay securely with Paystack. ₦5,000 per can, no delivery fee.');
  const co = useCheckout();
  const [basketVisible, setBasketVisible] = useState(false);
  const [when, setWhen] = useState<'asap' | 'scheduled'>('asap');
  const basket = useRef<HTMLElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setBasketVisible(e.isIntersecting), { threshold: 0.15 });
    if (basket.current) io.observe(basket.current);
    return () => io.disconnect();
  }, []);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? '');
    co.submit({
      name: get('name'), email: get('email'), phone: get('phone'), fulfilment_id: get('fulfilment_id'),
      address: get('address'), notes: get('notes'), age_confirmed: data.get('age_confirmed') === 'on',
      schedule: when === 'scheduled' ? { date: get('delivery_date'), window: get('delivery_window') } : null,
    });
  };

  const lines = co.products.filter(p => co.cart[p.id]);
  const showBar = (co.count > 0 || !!co.pending) && !basketVisible;

  return (
    <div className="bg-whip text-clay">
      <section className="page-hero on-light !border-b-0 !pb-[clamp(30px,4vw,50px)]" aria-labelledby="ph">
        <Split as="h1" id="ph">Ready when <Lite>you are.</Lite></Split>
        <p className="lede" data-reveal style={{ '--d': 0.3 } as CSSProperties}>
          Pick your cans, tell us where to bring them, and pay securely with Paystack. ₦5,000 per can, no delivery fee.
        </p>
        <ol className="order-steps mt-[30px]" data-reveal style={{ '--d': 0.4 } as CSSProperties}>
          <li>Pick your flavours</li><li>Pay with Paystack</li><li>We deliver, cold</li>
        </ol>
      </section>

      {(co.availability.kind === 'disabled' || co.availability.kind === 'error') && (
        <p role="status" className="mx-gutter mb-6 rounded-2xl bg-[color-mix(in_srgb,var(--color-sun)_45%,var(--whip))] px-5 py-4 text-[15px] leading-normal [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-[3px]">
          {co.availability.kind === 'disabled'
            ? <>Online payments are being switched on. Build your basket below, or <a href={whatsapp()}>order on WhatsApp</a> in the meantime.</>
            : <>Online checkout is unavailable right now. <a href={whatsapp()}>Order on WhatsApp</a> or email hi@nitecapcocktail.com.</>}
        </p>
      )}

      <div className="grid items-start gap-[clamp(20px,3vw,44px)] px-gutter pb-[clamp(80px,10vw,140px)] min-[901px]:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        <section aria-labelledby="menu-heading">
          <h2 id="menu-heading" className="mb-[22px] text-[clamp(26px,2.6vw,36px)]">Pick your cans</h2>
          {co.availability.kind === 'loading' && <p className="text-clay-soft">Loading the lineup…</p>}
          <div className="grid grid-cols-2 gap-[clamp(10px,1.6vw,22px)] min-[901px]:grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
            {co.products.map((p, i) => (
              <ProductCard
                key={p.id} product={p} index={i} quantity={co.cart[p.id] || 0}
                disabled={co.locked || co.busy}
                bump={co.bumped?.id === p.id ? co.bumped.n : 0}
                onChange={n => co.setQuantity(p.id, n)}
              />
            ))}
          </div>
        </section>

        <aside
          id="basket" ref={basket} aria-labelledby="basket-heading"
          className="scroll-mt-5 rounded-brand bg-clay p-[clamp(22px,2.2vw,32px)] text-whip shadow-[0_40px_80px_-40px_color-mix(in_srgb,var(--clay)_60%,transparent)] min-[901px]:sticky min-[901px]:top-[100px]"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="basket-heading" className="mb-[18px] text-[clamp(26px,2.6vw,36px)]">Your basket</h2>
            <span className="caps text-[13px] tracking-[.1em] text-whip-dim">{co.count} cans</span>
          </div>

          <ul>
            {lines.length === 0 && <li className="border-b border-line-dark py-3 text-[15px] text-whip-dim">Your basket is waiting. Tap a can to add it.</li>}
            {lines.map(p => (
              <li key={p.id} className="co-line flex justify-between gap-3.5 border-b border-line-dark py-3 text-[15px]">
                <i className="mt-1.5 size-2.5 flex-none rounded-full" style={{ background: flavourById(p.id)?.tint }} />
                <span className="flex-1">{p.name} × {co.cart[p.id]}</span>
                <span>{money(co.cart[p.id] * p.price)}</span>
              </li>
            ))}
          </ul>

          <dl className="mt-[18px] mb-[26px] text-[15px] text-whip-dim [&>div]:my-2 [&>div]:flex [&>div]:justify-between">
            <div><dt>Subtotal</dt><dd>{money(co.subtotal)}</dd></div>
            <div><dt>Delivery</dt><dd>{money(co.fee)}</dd></div>
            <div className="serif !mt-3.5 border-t border-line-dark pt-3.5 text-[28px] font-semibold text-whip"><dt>Total</dt><dd>{money(co.total)}</dd></div>
          </dl>

          <form onSubmit={onSubmit} onInput={co.touchForm}>
            <fieldset disabled={co.locked} className="min-w-0 disabled:opacity-60">
              <legend className="serif mb-2 text-[22px] font-semibold">Your details</legend>
              <label className={field}><span>Full name</span><input className={input} name="name" autoComplete="name" minLength={2} maxLength={120} required /></label>
              <label className={field}><span>Email</span><input className={input} name="email" type="email" autoComplete="email" maxLength={254} required /></label>
              <label className={field}><span>Phone number</span><input className={input} name="phone" type="tel" autoComplete="tel" maxLength={30} required /></label>
              {co.fulfilment.length > 1 ? (
                <label className={field}>
                  <span>Delivery or pickup</span>
                  <select className={`${input} [&>option]:text-clay`} name="fulfilment_id" required value={co.fulfilmentId} onChange={e => co.setFulfilmentId(e.target.value)}>
                    {co.fulfilment.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </label>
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
                <label className={field}>
                  <span>Delivery address</span>
                  <textarea className={`${input} min-h-[76px] resize-y`} name="address" autoComplete="street-address" placeholder="Street address, area and city" minLength={5} maxLength={600} required />
                </label>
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

      {/* mobile: floating basket summary */}
      <a
        href="#basket" aria-label="View basket"
        className={`fixed inset-x-3 bottom-3 z-60 flex items-center gap-3.5 rounded-full bg-clay px-[18px] py-3.5 text-[15px] text-whip no-underline shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--whip)_40%,transparent),0_18px_40px_rgb(0_0_0/30%)] transition-transform duration-[600ms] ease-spring min-[901px]:hidden ${showBar ? '' : 'translate-y-[140%]'}`}
      >
        <span><b className="serif text-lg">{co.count}</b> cans</span>
        <span>{money(co.total)}</span>
        <span className="ml-auto font-semibold">Checkout →</span>
      </a>
    </div>
  );
}

function WhenPicker({ config, when, setWhen, pickup, disabled }: {
  config: ScheduleConfig; when: 'asap' | 'scheduled'; setWhen: (w: 'asap' | 'scheduled') => void; pickup: boolean; disabled: boolean;
}) {
  const choices = [
    { id: 'asap', title: 'As soon as possible', sub: pickup ? "We'll message you when it's ready" : 'We\'ll confirm the time with you' },
    { id: 'scheduled', title: 'Schedule it', sub: 'Pick a date & time — great for events' },
  ] as const;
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
          <label className={field}>
            <span>Date</span>
            <input className={`${input} [color-scheme:dark]`} type="date" name="delivery_date" required min={config.earliest} max={config.latest} defaultValue={config.earliest} />
          </label>
          <label className={field}>
            <span>Time</span>
            <select className={`${input} [&>option]:text-clay`} name="delivery_window" required defaultValue={config.windows[0]?.id}>
              {config.windows.map(w => <option key={w.id} value={w.id}>{w.label}</option>)}
            </select>
          </label>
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
