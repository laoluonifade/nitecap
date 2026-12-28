import { useId, useMemo, useRef, useState } from 'react';
import { dayLabel, naira, nairaShort, type Stats } from './adminApi';

const H = 220;          // plot height (px)
const AXIS_W = 52;      // y-axis label column
const GAP = 2;          // surface gap between bars

/** Nice round ceiling for the y-axis: 1, 2, 2.5, 5 × 10^n. */
function niceMax(v: number): number {
  if (v <= 0) return 100_00; // ₦100 so an empty chart still has an axis
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find(m => m * p >= v) ?? 10) * p;
}

/**
 * Revenue per day (or month for all time). One series, so one colour and no legend;
 * a hover/focus tooltip gives the exact figures and a hidden table gives screen readers the data.
 */
export function RevenueChart({ series }: { series: Stats['series'] }) {
  const { points, unit } = series;
  const [hover, setHover] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const tableId = useId();
  const max = useMemo(() => niceMax(Math.max(...points.map(p => p.revenue), 0)), [points]);
  const ticks = [0, max / 2, max];
  // label every bar for short series, otherwise about six evenly spaced
  const every = points.length <= 8 ? 1 : Math.ceil(points.length / 6);
  const active = hover !== null ? points[hover] : null;

  return (
    <div>
      <div className="relative flex" style={{ height: H + 28 }}>
        {/* y axis */}
        <div className="relative flex-none text-right text-[11px] text-clay-soft tabular-nums" style={{ width: AXIS_W, height: H }} aria-hidden="true">
          {ticks.map(t => (
            <span key={t} className="absolute right-2 -translate-y-1/2" style={{ top: H - (t / max) * H }}>{nairaShort(t)}</span>
          ))}
        </div>

        <div ref={plot} className="relative min-w-0 flex-1" onPointerLeave={() => setHover(null)}>
          {/* recessive grid */}
          {ticks.map(t => (
            <div key={t} className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-clay/25' : 'bg-clay/8'}`} style={{ top: H - (t / max) * H }} aria-hidden="true" />
          ))}

          <div
            className="absolute inset-x-0 top-0 flex items-end rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-clay" style={{ height: H, gap: GAP }}
            role="group" tabIndex={0} aria-describedby={tableId}
            aria-label={`Revenue by ${unit}. Use the left and right arrow keys to read each ${unit}.`}
            onFocus={() => setHover(h => h ?? points.length - 1)} onBlur={() => setHover(null)}
            onKeyDown={e => {
              if (e.key === 'ArrowLeft') { e.preventDefault(); setHover(h => Math.max(0, (h ?? points.length) - 1)); }
              if (e.key === 'ArrowRight') { e.preventDefault(); setHover(h => Math.min(points.length - 1, (h ?? -1) + 1)); }
            }}
          >
            {points.map((p, i) => {
              const h = p.revenue > 0 ? Math.max(3, (p.revenue / max) * H) : 0;
              return (
                // full-height hit target, bigger than the bar
                <div key={p.label} className="relative h-full min-w-0 flex-1" onPointerEnter={() => setHover(i)} aria-hidden="true">
                  <span
                    className={`absolute inset-x-0 bottom-0 mx-auto max-w-[28px] rounded-t-[4px] transition-colors ${hover === i ? 'bg-clay' : hover === null ? 'bg-clay/80' : 'bg-clay/45'}`}
                    style={{ height: h }}
                  />
                </div>
              );
            })}
          </div>

          {/* x labels */}
          <div className="absolute inset-x-0 flex text-[11px] text-clay-soft" style={{ top: H + 8, gap: GAP }} aria-hidden="true">
            {points.map((p, i) => (
              <span key={p.label} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
                {i % every === 0 || i === points.length - 1 ? dayLabel(p.label) : ''}
              </span>
            ))}
          </div>

          {/* tooltip */}
          {active && hover !== null && (
            <div role="status" aria-live="polite"
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-xl bg-clay px-3 py-2 text-[12px] whitespace-nowrap text-whip shadow-[0_10px_30px_rgb(0_0_0/25%)]"
              style={{
                left: `clamp(70px, ${((hover + 0.5) / points.length) * 100}%, calc(100% - 70px))`,
                top: Math.max(0, H - (active.revenue / max) * H - 64),
              }}
            >
              <span className="block text-whip-dim">{dayLabel(active.label, true)}</span>
              <b className="block text-[14px] tabular-nums">{naira(active.revenue)}</b>
              <span className="text-whip-dim">{active.orders} {active.orders === 1 ? 'order' : 'orders'}</span>
            </div>
          )}
        </div>
      </div>

      <table id={tableId} className="sr-only">
        <caption>Revenue by {unit}</caption>
        <thead><tr><th>{unit === 'day' ? 'Day' : 'Month'}</th><th>Revenue</th><th>Orders</th></tr></thead>
        <tbody>{points.map(p => <tr key={p.label}><td>{dayLabel(p.label, true)}</td><td>{naira(p.revenue)}</td><td>{p.orders}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
