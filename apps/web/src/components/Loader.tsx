import { useEffect, useState } from 'react';
import { HERO_FLAVOURS } from '../data/site';
import { html, prefersReducedMotion } from '../lib/motion';

const DURATION = 2500;

/**
 * Full-screen colourful intro on a full page load (refresh / direct visit).
 * In-app navigation never remounts it, so it only ever plays once per load.
 * Adds `html.is-ready` when done, which kicks off the hero entrance.
 */
export function Loader() {
  const [show, setShow] = useState(() => !prefersReducedMotion());

  useEffect(() => {
    const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => html().classList.add('is-ready')));
    if (!show) { ready(); return; }
    let done: number | undefined;
    const end = window.setTimeout(() => { ready(); done = window.setTimeout(() => setShow(false), 1200); }, DURATION);
    return () => { clearTimeout(end); clearTimeout(done); };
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
    </div>
  );
}
