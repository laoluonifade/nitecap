import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { FlavourCard } from '../../components/FlavourCard';
import { Arrow } from '../../components/Icons';
import { Lite, Split } from '../../components/Split';
import { FLAVOURS } from '../../data/site';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { clamp, prefersReducedMotion } from '../../lib/motion';

/** Pinned section whose card track slides sideways as you scroll down. */
export function Lineup() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLParagraphElement>(null);
  const dist = useRef(0);
  const reduce = prefersReducedMotion();

  const measure = () => {
    if (reduce || !section.current || !track.current) return;
    dist.current = Math.max(0, track.current.scrollWidth - track.current.clientWidth);
    section.current.style.height = `${dist.current + innerHeight}px`;
  };

  useScrollFrame(() => {
    const el = section.current, tr = track.current;
    if (reduce || !el || !tr) return;
    const r = el.getBoundingClientRect();
    const p = clamp(-r.top / (r.height - innerHeight));
    tr.style.transform = `translate3d(${(-p * dist.current).toFixed(1)}px,0,0)`;
    const n = FLAVOURS.length;
    if (count.current) count.current.textContent = `${String(Math.min(n, 1 + Math.floor(p * n))).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  }, measure);

  // mobile: the card in the middle of the screen grows, neighbours recede
  useEffect(() => {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => en.target.classList.toggle('is-center', en.intersectionRatio >= 0.6));
    }, { threshold: [0, 0.6, 1] });
    track.current?.querySelectorAll('.card, .card-end').forEach(c => io.observe(c));
    return () => io.disconnect();
  }, []);

  return (
    <section className="lineup" id="lineup" ref={section} aria-labelledby="lineup-title">
      <div className="lineup-pin">
        <div className="lineup-head">
          <Split id="lineup-title">Pick your kind <Lite>of trouble.</Lite></Split>
          <div>
            <p>Five cocktails and one mocktail. Same can, same chill, every time. Tap one to order it.</p>
            <p className="lineup-count" ref={count} aria-hidden="true">01 / 06</p>
          </div>
        </div>
        <div className="lineup-track" ref={track}>
          {FLAVOURS.map((f, i) => <FlavourCard key={f.id} flavour={f} index={i} copy={f.pitch} />)}
          <div className="card-end">
            <img src="/brand/icon-on-light.svg" alt="" />
            <h3>Can't pick one? <span className="lite">Mix the box.</span></h3>
            <p>Mix &amp; match any flavours — ₦5,000 a can.</p>
            <Link className="btn" to="/order" data-magnetic>Build my order <Arrow /></Link>
          </div>
        </div>
      </div>
    </section>
  );
}
