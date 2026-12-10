import { useEffect, useRef, useState } from 'react';
import { HERO_FLAVOURS } from '../data/site';
import { clamp, html, prefersReducedMotion } from '../lib/motion';

const DURATION = 2500;

/**
 * Full-screen colourful intro on a full page load (refresh / direct visit).
 * In-app navigation never remounts it, so it only ever plays once per load.
 * Adds `html.is-ready` when done, which kicks off the hero entrance.
 */
export function Loader() {
  const [show, setShow] = useState(() => !prefersReducedMotion());
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => html().classList.add('is-ready')));
    if (!show) { ready(); return; }
    const t0 = performance.now();
    let raf = 0, done: number | undefined;
    const tick = (now: number) => {
      const p = clamp((now - t0) / DURATION);
      if (count.current) count.current.textContent = String(Math.round(p * 100)).padStart(3, '0');
      if (p < 1) raf = requestAnimationFrame(tick);
      else { ready(); done = window.setTimeout(() => setShow(false), 1200); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); clearTimeout(done); };
  }, [show]);

  if (!show) return null;
  return (
    <div className="loader" aria-hidden="true">
      {HERO_FLAVOURS.map((f, i) => (
        <div className="ld-panel" key={f.id} style={{ '--c': f.tint, '--i': i } as React.CSSProperties}>
          <span className="ld-word">{f.loaderWord}</span>
          <img src={f.image} alt="" />
        </div>
      ))}
      <div className="ld-panel ld-final" style={{ '--i': HERO_FLAVOURS.length } as React.CSSProperties}>
        <img src="/brand/logo-stacked-on-dark.svg" alt="" />
      </div>
      <span className="loader-count" ref={count}>000</span>
    </div>
  );
}
