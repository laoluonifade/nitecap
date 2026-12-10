import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Arrow } from '../../components/Icons';
import { HERO_FLAVOURS } from '../../data/site';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { clamp, hasFinePointer, prefersReducedMotion } from '../../lib/motion';

const CYCLE_MS = 5000;

/** Morphing blob cycles through the cans; tilts toward the pointer; lifts away on mobile scroll. */
export function Hero() {
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const section = useRef<HTMLElement>(null);

  const show = (next: number) => {
    setLeaving(index);
    setIndex((next + HERO_FLAVOURS.length) % HERO_FLAVOURS.length);
  };

  useEffect(() => {
    if (leaving === null) return;
    const t = setTimeout(() => setLeaving(null), 900);
    return () => clearTimeout(t);
  }, [leaving]);

  // auto-advance unless hovered, off-screen, hidden tab or reduced motion
  useEffect(() => {
    if (paused || !onScreen || !tabVisible || prefersReducedMotion()) return;
    const t = setTimeout(() => show(index + 1), CYCLE_MS);
    return () => clearTimeout(t);
  }, [index, paused, onScreen, tabVisible]);

  useEffect(() => {
    const vis = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, []);

  useEffect(() => {
    const el = section.current!;
    const io = new IntersectionObserver(([en]) => setOnScreen(en.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    if (!hasFinePointer() || prefersReducedMotion()) return () => io.disconnect();
    const move = (e: PointerEvent) => {
      el.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3));
      el.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3));
    };
    el.addEventListener('pointermove', move);
    return () => { io.disconnect(); el.removeEventListener('pointermove', move); };
  }, []);

  useScrollFrame(() => {
    const el = section.current;
    if (!el || innerWidth > 900 || prefersReducedMotion()) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--hp', clamp(-r.top / (r.height * 0.8)).toFixed(3));
  });

  return (
    <section className="hero" ref={section} aria-label="Nitecap flavours">
      <div className="hero-copy">
        <h1>
          <span className="line"><span>Better than</span></span>
          <span className="line"><span>a buzz. <span className="lite">Time</span></span></span>
          <span className="line"><span className="lite">for a Nitecap.</span></span>
        </h1>
        <p className="hero-sub fade-up">Chilled cocktails &amp; mocktails in a 200ml can. No bartender, no mixing — just crack it cold and get on with your night.</p>
        <div className="hero-actions fade-up d3 on-light">
          <Link className="btn btn-lg" to="/order" data-magnetic>Order now <Arrow /></Link>
          <a className="btn btn-ghost btn-lg" href="#lineup" data-magnetic>See the lineup</a>
        </div>
      </div>

      <div
        className="hero-stage"
        data-cursor="Next"
        onClick={() => show(index + 1)}
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
      >
        <div className="blob">
          {HERO_FLAVOURS.map((f, i) => (
            <img
              key={f.id}
              src={f.image}
              alt={`Nitecap ${f.name} can`}
              loading={i ? 'lazy' : undefined}
              className={i === index ? 'is-active' : i === leaving ? 'is-leaving' : ''}
            />
          ))}
        </div>
        <div className="flavour-tag" aria-live="polite">
          <small>Now pouring</small><strong>{HERO_FLAVOURS[index].name}</strong>
        </div>
      </div>
    </section>
  );
}
