import { Fragment, type ReactNode } from 'react';

const Icon = () => <img src="/brand/icon-on-dark.svg" alt="" />;

/** One rotated band; items are separated by the brand icon (or dots when `dots`). */
function Band({ items, reverse, dots }: { items: ReactNode[]; reverse?: boolean; dots?: boolean }) {
  const track = (
    <div className="marquee-track">
      {items.map((item, i) => (
        <Fragment key={i}>{item} {dots ? <i className="dot" /> : <Icon />} </Fragment>
      ))}
    </div>
  );
  return <div className={`marquee${reverse ? ' rev' : ''}`}>{track}{track}</div>;
}

export function Marquees({ bands }: { bands: { items: ReactNode[]; dots?: boolean }[] }) {
  return (
    <div className="marquees" aria-hidden="true">
      {bands.map((b, i) => <Band key={i} items={b.items} dots={b.dots} reverse={i % 2 === 1} />)}
    </div>
  );
}
