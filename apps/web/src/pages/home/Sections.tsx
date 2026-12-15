import { useRef } from 'react';
import { Link } from 'react-router';
import { Arrow } from '../../components/Icons';
import { Lite, Split } from '../../components/Split';
import { STOCKISTS, StockTile } from '../../components/StockTile';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { clamp } from '../../lib/motion';

export function Stats() {
  const stats = [
    { count: 6, label: 'Flavours' },
    { count: 200, label: 'Per can', after: 'ml' },
    { count: 5000, label: 'Cans from', before: '₦' },
    { count: 0, label: 'Mixing required' },
  ];
  return (
    <section className="stats" aria-label="Nitecap in numbers">
      {stats.map(s => (
        <div className="stat" key={s.label + s.count} data-count={s.count}>
          <b>{s.before && <sup>{s.before}</sup>}<span className="num">0</span>{s.after && <sup>{s.after}</sup>}</b>
          <span>{s.label}</span>
        </div>
      ))}
    </section>
  );
}

/** Panel grows from an inset card to full bleed as it scrolls in. */
export function EventsTeaser() {
  const panel = useRef<HTMLDivElement>(null);
  useScrollFrame(() => {
    const el = panel.current;
    if (!el) return;
    el.style.setProperty('--e', clamp((innerHeight - el.getBoundingClientRect().top) / (innerHeight * 0.75)).toFixed(3));
  });
  return (
    <section className="expand" aria-labelledby="events-title">
      <div className="expand-panel" ref={panel}>
        <div>
          <Split id="events-title">No bar setup. <Lite>Just chill &amp; serve.</Lite></Split>
          <p data-reveal>Weddings, launches, dinners, festivals. Stock a cooler, hand out cans, skip the cocktail queue entirely.</p>
          <Link className="btn btn-whip btn-lg" to="/events" data-magnetic data-reveal>Plan an event <Arrow /></Link>
        </div>
        <div className="expand-media">
          <img src="/photos/stacked-cans.jpg" alt="Nitecap cans stacked on a table at a party" loading="lazy" />
          <div className="sticker">From 50<br />cans<small>EVENT ORDERS</small></div>
        </div>
      </div>
    </section>
  );
}

export function Stockists() {
  return (
    <section className="bg-whip px-gutter py-[clamp(90px,10vw,140px)] text-clay" aria-labelledby="stock-title">
      <Split id="stock-title" className="mb-11 text-[clamp(42px,5.4vw,84px)] leading-none">Grab 'em <Lite>everywhere.</Lite></Split>
      <div className="grid grid-cols-1 gap-4 min-[561px]:grid-cols-2 min-[1001px]:grid-cols-4">
        {STOCKISTS('Delivery in Lagos').map((t, i) => <StockTile key={t.name} tile={t} delay={i * 0.08} />)}
      </div>
    </section>
  );
}
