import { useRef } from 'react';
import { Lite, Split } from '../../components/Split';
import { useScrollFrame } from '../../hooks/useScrollFrame';
import { clamp, prefersReducedMotion } from '../../lib/motion';

type Shot = { src: string; alt: string; ar: string; time: string; caption: string };
const COLUMNS: { speed: number; shots: Shot[] }[] = [
  { speed: 0.06, shots: [
    { src: '/photos/amber-glow.jpg', alt: 'Passion Star cans glowing amber in a fridge', ar: '4/5', time: '01:12', caption: "The fridge, after everyone's arrived." },
    { src: '/photos/cans-from-above.jpg', alt: 'Open Nitecap cans on a wooden table', ar: '1/1', time: '23:40', caption: 'Tabs popped, table set.' },
  ] },
  { speed: -0.08, shots: [
    { src: '/photos/event-hands.jpg', alt: 'Two hands holding Nitecap cans at an event', ar: '3/4', time: '21:05', caption: 'One for you, one for me.' },
    { src: '/photos/party-red.jpg', alt: 'A Nitecap can held up under red party lights', ar: '4/5', time: '00:30', caption: 'Somewhere in Lagos, still going.' },
  ] },
  { speed: 0.12, shots: [
    { src: '/photos/after-dark-table.jpg', alt: 'Nitecap cans on a dark table', ar: '3/4', time: '22:15', caption: 'The second round.' },
    { src: '/photos/box-of-cans.jpg', alt: 'A box of Nitecap cans with branded wrapping', ar: '1/1', time: '20:00', caption: 'Delivered to the door.' },
  ] },
];

/** Three parallax columns on desktop; a tilting two-up grid on mobile. */
export function AfterDark() {
  const cols = useRef<(HTMLDivElement | null)[]>([]);
  const shots = useRef<(HTMLElement | null)[]>([]);

  useScrollFrame(() => {
    if (prefersReducedMotion()) return;
    const vh = innerHeight;
    cols.current.forEach((el, i) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--sy', ((r.top + r.height / 2 - vh / 2) * COLUMNS[i].speed).toFixed(1));
    });
    if (innerWidth <= 900) shots.current.forEach(el => {
      if (!el) return;
      el.style.setProperty('--v', clamp((vh - el.getBoundingClientRect().top) / (vh * 0.55)).toFixed(3));
    });
  });

  let n = 0;
  return (
    <section className="after-dark" aria-labelledby="ad-title">
      <div className="after-dark-head">
        <Split id="ad-title">Made for the rooms <Lite>you're already in.</Lite></Split>
        <p data-reveal>A hand passing a can across the table. The fridge glowing at 1am. The party still running in the next room. That's where Nitecap lives.</p>
      </div>
      <div className="collage">
        {COLUMNS.map((col, c) => (
          <div className="collage-col" key={c} ref={el => { cols.current[c] = el; }}>
            {col.shots.map(s => {
              const k = n++;
              return (
                <figure className="shot m-0" key={s.src} ref={el => { shots.current[k] = el; }}>
                  <div className="shot-frame">
                    <img src={s.src} alt={s.alt} loading="lazy" style={{ '--ar': s.ar } as React.CSSProperties} />
                  </div>
                  <figcaption><b>{s.time}</b> {s.caption}</figcaption>
                </figure>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
