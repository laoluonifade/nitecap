import { useState } from 'react';
import { CtaBand } from '../components/CtaBand';
import { Arrow } from '../components/Icons';
import { PageHero } from '../components/PageHero';
import { Lite, Split } from '../components/Split';
import { CONTACT, FLAVOURS, MOCKTAIL_PRICE_NAIRA, PRICE_NAIRA, whatsapp } from '../data/site';
import { useTitle } from '../hooks/useTitle';

const EVENT_MSG = "Hi Nitecap! I'd like to order for an event. Date: , Location: , Guests: , Flavours: ";
const naira = (n: number) => '₦' + n.toLocaleString('en-NG');
const d = (n: number) => ({ '--d': n }) as React.CSSProperties;

const USES = [
  { title: 'Welcome drinks', copy: 'Give guests something exciting the moment they arrive.' },
  { title: 'Table service', copy: 'Place chilled Nitecap on tables for guests to grab and enjoy.' },
  { title: 'Bar & after-party', copy: 'A fast cocktail for guests who don’t want to wait at the bar.' },
  { title: 'Large events', copy: 'Festivals, corporate events and launches where speed matters.' },
];
const WHY = [
  ['Ready to serve', 'No prep required.'],
  ['Consistent', 'Every can delivers the same drink.'],
  ['Easy to stock', 'Simple to chill, transport and serve.'],
  ['Something different', 'A fun alternative to the usual event drinks.'],
  ['Built for scale', 'Fast service without a big cocktail team.'],
];
const CHECKLIST = ['Event date', 'Location', 'Number of guests', 'Quantity', 'Preferred flavours', 'Delivery needs'];

export default function Events() {
  useTitle('Events — Nitecap', 'Ready-to-drink cocktails & mocktails for parties, weddings, corporate events and festivals.');
  return (
    <>
      <PageHero
        title={<>No bar setup. <Lite>Just chill &amp; serve.</Lite></>}
        lede="Ready-to-drink cocktails & mocktails for parties, weddings, corporate events, festivals, dinners and celebrations. No mixing, no complicated bar — just good drinks, fast."
        photo={{ src: '/photos/event-hands.jpg', alt: 'Two hands holding Nitecap cans at an event' }}
      >
        <div className="hero-actions mt-8" data-reveal>
          <a className="btn btn-lg" href={whatsapp(EVENT_MSG)} data-magnetic>Plan my event <Arrow /></a>
          <a className="btn btn-ghost btn-lg" href="#calculator" data-magnetic>How many cans?</a>
        </div>
      </PageHero>

      <section className="section" aria-labelledby="menu-t">
        <Split id="menu-t" className="section-title">The <Lite>menu.</Lite></Split>
        <div className="grid grid-cols-1 gap-x-12 border-t-[1.5px] border-clay min-[861px]:grid-cols-2">
          {FLAVOURS.map(f => (
            <div key={f.id} data-reveal
              className="grid grid-cols-[58px_1fr_auto] items-center gap-[18px] border-b border-line-light py-5 transition-[padding] duration-500 ease-out hover:pl-2.5">
              <span className="size-[58px] overflow-hidden rounded-full"><img className="size-full scale-[1.45] object-cover" src={f.image} alt="" loading="lazy" /></span>
              <div>
                <h3 className="text-[25px] leading-tight">{f.name}</h3>
                <p className="mt-1 text-[15px] text-clay-soft">{f.description}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[.12em] ${f.kind === 'Mocktail' ? 'bg-clay text-whip' : 'shadow-[inset_0_0_0_1px_currentColor]'}`}>{f.kind}</span>
            </div>
          ))}
        </div>
      </section>

      <Calculator />

      <section className="section !pt-0" aria-labelledby="use-t">
        <Split id="use-t" className="section-title">Where Nitecap <Lite>fits in.</Lite></Split>
        <div className="grid grid-cols-1 gap-4 min-[561px]:grid-cols-2 min-[1001px]:grid-cols-4">
          {USES.map((u, i) => {
            const dark = i % 2 === 0;
            return (
              <div key={u.title} data-reveal style={d(i * 0.08)}
                className={`group relative flex min-h-[230px] flex-col justify-between overflow-hidden rounded-brand p-7 transition-transform duration-[600ms] ease-out hover:-translate-y-2 min-[561px]:min-h-80 ${dark ? 'bg-clay text-whip' : 'bg-whip-2 text-clay shadow-[inset_0_0_0_1.5px_var(--line-light)]'}`}>
                <img className="absolute top-6 right-[26px] w-9 transition-transform duration-[800ms] ease-spring group-hover:-translate-y-1.5" src={`/brand/icon-on-${dark ? 'dark' : 'light'}.svg`} alt="" />
                <span className="text-[13px] font-semibold tracking-[.1em]">{String(i + 1).padStart(2, '0')}</span>
                <div><h3 className="mb-2 text-[30px] leading-[1.05]">{u.title}</h3><p className="text-[15px] opacity-80">{u.copy}</p></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="section !pt-0" aria-labelledby="why-t">
        <Split id="why-t" className="section-title">Why <Lite>Nitecap?</Lite></Split>
        <div className="grid grid-cols-1 border-y-[1.5px] border-clay min-[561px]:grid-cols-2 min-[1001px]:grid-cols-5">
          {WHY.map(([title, copy], i) => (
            <div key={title} data-reveal style={d(i * 0.06)}
              className="border-b border-line-light px-[22px] pt-[30px] pb-9 min-[561px]:border-r min-[1001px]:border-b-0 min-[1001px]:last:border-r-0">
              <b className="serif mb-2.5 block text-2xl leading-[1.1] font-semibold">{title}</b>
              <span className="text-[15px] text-clay-soft">{copy}</span>
            </div>
          ))}
        </div>
      </section>

      <CtaBand stacked>
        <h2 className="mb-6">Make it a <span className="lite">Nitecap event.</span></h2>
        <p className="mb-5">To prepare your order, send us:</p>
        <ul className="mb-[34px] flex flex-wrap gap-2.5">
          {CHECKLIST.map(c => (
            <li key={c} className="rounded-full px-[18px] py-3 text-[15px] font-medium shadow-[inset_0_0_0_1px_var(--line-dark)] transition-colors hover:bg-whip hover:text-clay">{c}</li>
          ))}
        </ul>
        <div className="hero-actions">
          <a className="btn btn-whip btn-lg" href={whatsapp(EVENT_MSG)} data-magnetic>Order on WhatsApp <Arrow /></a>
          <a className="btn btn-ghost btn-lg" href={`mailto:${CONTACT.email}?subject=Nitecap%20event%20order`}>Email the team</a>
        </div>
        <p className="mt-6">For large-scale events and special requirements, talk to the Nitecap team about available options.</p>
      </CtaBand>
    </>
  );
}

function Calculator() {
  const [guests, setGuests] = useState(100);
  const min = 20, max = 600;
  const lo = guests, hi = Math.ceil(guests * 1.5);
  const icons = Math.round(hi / 10);
  const label = 'mb-2 block caps';

  return (
    <section className="section !pt-0" id="calculator" aria-labelledby="calc-t">
      <Split id="calc-t" className="section-title">How many cans <Lite>do you need?</Lite></Split>
      <div className="price-pill" data-reveal="scale"><b>{naira(PRICE_NAIRA)}</b><span>per cocktail can · mocktail {naira(MOCKTAIL_PRICE_NAIRA)} · mix &amp; match</span></div>
      <div className="grid grid-cols-1 overflow-hidden rounded-brand shadow-[inset_0_0_0_1.5px_var(--clay)] min-[861px]:grid-cols-2" data-reveal>
        <div className="bg-whip-2 p-[clamp(28px,4vw,56px)]">
          <label htmlFor="guests" className={label}>Expected guests</label>
          <output htmlFor="guests" className="serif mb-[26px] block text-[clamp(68px,9vw,140px)] leading-[.95] font-semibold tabular-nums">
            {guests.toLocaleString()}<small className="ml-2 font-sans text-[.2em] font-medium">guests</small>
          </output>
          <input
            id="guests" className="range" type="range" min={min} max={max} step={10} value={guests}
            onChange={e => setGuests(Number(e.target.value))}
            style={{ '--fill': `${((guests - min) / (max - min)) * 100}%` } as React.CSSProperties}
          />
          <div className="mt-3 flex justify-between text-xs font-medium text-clay-soft" aria-hidden="true">
            {[20, 150, 300, 450, 600].map(t => <span key={t}>{t}</span>)}
          </div>
        </div>
        <div className="grid content-center gap-7 bg-clay p-[clamp(28px,4vw,56px)] text-whip" aria-live="polite">
          <div>
            <span className="mb-1.5 block caps text-whip-dim">Recommended</span>
            <b className="serif block text-[clamp(38px,4.4vw,64px)] leading-none font-semibold tabular-nums">
              {lo.toLocaleString()}<em className="font-light not-italic">–</em>{hi.toLocaleString()}
            </b>
          </div>
          <div>
            <span className="mb-1.5 block caps text-whip-dim">Estimated cost</span>
            <b className="serif block text-[clamp(24px,2.6vw,38px)] leading-none font-semibold tabular-nums">
              {/* low end all mocktail, high end all cocktails */}
              {naira(lo * MOCKTAIL_PRICE_NAIRA)} – {naira(hi * PRICE_NAIRA)}
            </b>
          </div>
          <div className="flex min-h-[26px] flex-wrap gap-1.5" aria-hidden="true">
            {Array.from({ length: icons }, (_, i) => <img key={i} className="can-icon h-auto w-[15px]" src="/brand/icon-on-dark.svg" alt="" />)}
          </div>
          <p className="text-sm text-whip-dim">Each icon ≈ 10 cans. We suggest 1–1.5 cans per guest; final quantities depend on event length and what else is on the bar.</p>
        </div>
      </div>
    </section>
  );
}
