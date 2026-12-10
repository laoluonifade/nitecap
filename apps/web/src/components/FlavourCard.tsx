import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import type { Flavour } from '../data/site';

/** Dark can card linking straight into the basket with that flavour added. */
export function FlavourCard({ flavour, index, copy, className = '', style, reveal }: {
  flavour: Flavour; index: number; copy: string; className?: string; style?: CSSProperties; reveal?: boolean;
}) {
  return (
    <Link
      className={`card ${className}`}
      to={`/order?add=${flavour.id}`}
      data-cursor="Add"
      data-reveal={reveal ? '' : undefined}
      style={style}
    >
      <span className="card-num">{String(index + 1).padStart(2, '0')}</span>
      <span className="card-kind">{flavour.kind}</span>
      <div className="card-media"><img src={flavour.image} alt={`Nitecap ${flavour.name} can`} loading="lazy" /></div>
      <div className="card-body">
        <h3>{flavour.name}</h3>
        <p>{copy}</p>
        <span className="card-order">Add to basket <span>→</span></span>
      </div>
    </Link>
  );
}
