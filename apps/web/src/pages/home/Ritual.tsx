import { useEffect, useRef, useState } from 'react';
import { Lite, Split } from '../../components/Split';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { clamp, hasFinePointer, prefersReducedMotion } from '../../lib/motion';

const STEPS = [
  { n: '01', title: 'Chill.', copy: 'Fridge, cooler, ice bucket. Nitecap is best served properly cold.', img: '/photos/amber-stack.jpg' },
  { n: '02', title: 'Crack.', copy: "Pull the tab. That's the whole recipe — mixed and balanced already.", img: '/photos/cans-from-above.jpg' },
  { n: '03', title: 'Cheers.', copy: 'Straight from the can or over ice. Your night, upgraded.', img: '/photos/event-hands.jpg' },
];

/** Rows fill on hover with a photo that trails the cursor (desktop);
 *  on phones the row nearest mid-screen fills and unfolds its photo. */
export function Ritual() {
  const [hover, setHover] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const peek = useRef<HTMLDivElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const hovering = useRef(false);
  hovering.current = hover !== null;

  useEffect(() => {
    if (!hasFinePointer() || prefersReducedMotion()) return;
    let cx = 0, cy = 0, raf = 0;
    const move = (e: PointerEvent) => { target.current = { x: e.clientX, y: e.clientY }; };
    const loop = () => {
      const { x, y } = target.current;
      const vx = x - cx;
      cx += vx * 0.14; cy += (y - cy) * 0.14;
      const on = hovering.current;
      if (peek.current) peek.current.style.transform =
        `translate(${cx}px, ${cy}px) translate(-50%, -50%) scale(${on ? 1 : 0.4}) rotate(${on ? clamp(vx * 0.08, -14, 14) : -12}deg)`;
      raf = requestAnimationFrame(loop);
    };
    addEventListener('pointermove', move, { passive: true });
    loop();
    return () => { cancelAnimationFrame(raf); removeEventListener('pointermove', move); };
  }, []);

  useScrollFrame(() => {
    if (innerWidth > 760) { setActive(null); return; }
    const vh = innerHeight;
    let best = -1, bestD = Infinity;
    rows.current.forEach((row, i) => {
      if (!row) return;
      const r = row.getBoundingClientRect();
      const d = Math.abs(r.top + Math.min(r.height, 220) / 2 - vh * 0.45);
      if (d < bestD) { bestD = d; best = i; }
    });
    setActive(bestD < vh * 0.35 ? best : null);
  });

  return (
    <section className="ritual" aria-labelledby="ritual-title">
      <div className="ritual-head">
        <Split id="ritual-title">Three steps. <Lite>Zero effort.</Lite></Split>
        <p data-reveal>The whole bar, minus the bar. Here's the entire ritual.</p>
      </div>
      <div className="rows">
        {STEPS.map((s, i) => (
          <div
            key={s.n}
            ref={el => { rows.current[i] = el; }}
            className={`row${active === i ? ' is-active' : ''}`}
            data-reveal
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="row-n">{s.n}</span>
            <h3>{s.title}</h3>
            <p>{s.copy}</p>
            <div className="row-img" aria-hidden="true"><img src={s.img} alt="" loading="lazy" /></div>
          </div>
        ))}
      </div>
      <div className={`peek${hover !== null ? ' on' : ''}`} ref={peek} aria-hidden="true">
        {STEPS.map((s, i) => <img key={s.n} src={s.img} alt="" loading="lazy" className={hover === i ? 'on' : ''} />)}
      </div>
    </section>
  );
}
