import { useRef } from 'react';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { clamp, prefersReducedMotion } from '../../lib/motion';

/** Words separated by spaces; entries in `hl` render in the light weight. */
const COPY: { t: string; hl?: boolean }[] = [
  { t: 'No bartender. No shaker. No waiting at the bar. Just a' },
  { t: 'cold can', hl: true },
  { t: 'of something good — the same perfect pour,' },
  { t: 'every single time.', hl: true },
];
const WORDS = COPY.flatMap(c => c.t.split(' ').map(w => ({ w, hl: !!c.hl })));
const SPAN = 4; // how many words are mid-transition at once

/** Pinned for 260vh; each word rises, sharpens and brightens with scroll. */
export function Manifesto() {
  const section = useRef<HTMLElement>(null);
  const words = useRef<(HTMLSpanElement | null)[]>([]);
  const reduce = prefersReducedMotion();

  useScrollFrame(() => {
    const el = section.current;
    if (!el || reduce) return;
    const r = el.getBoundingClientRect();
    const p = clamp(-r.top / Math.max(1, r.height - innerHeight));
    const t = clamp(p / 0.82) * (WORDS.length + SPAN);
    words.current.forEach((w, i) => w?.style.setProperty('--w', clamp((t - i) / SPAN).toFixed(3)));
    el.style.setProperty('--mp', clamp(p / 0.82).toFixed(3));
    el.style.setProperty('--me', clamp((p - 0.78) / 0.15).toFixed(3));
  });

  return (
    <section className={`manifesto${reduce ? '' : ' is-pinned'}`} ref={section} aria-label="About Nitecap">
      <div className="manifesto-pin">
        <p className="big">
          {WORDS.map((x, i) => (
            <span key={i}>
              <span className={`wd${x.hl ? ' hl' : ''}`} ref={el => { words.current[i] = el; }}>{x.w}</span>{' '}
            </span>
          ))}
        </p>
        <div className="manifesto-foot" aria-hidden="true">
          <span className="manifesto-bar"><i /></span>
          <img className="manifesto-icon" src="/brand/icon-on-dark.svg" alt="" />
        </div>
      </div>
    </section>
  );
}
