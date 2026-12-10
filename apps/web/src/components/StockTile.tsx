import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { CONTACT } from '../data/site';

type Tile = { name: string; note: string; status: string; to?: string; href?: string };

export const STOCKISTS = (lagos: string): Tile[] => [
  { name: 'Nitecap Direct', note: 'Order online · pay with Paystack', status: 'Preferred', to: '/order' },
  { name: 'Chowdeck', note: lagos, status: 'Available now', href: CONTACT.chowdeck },
  { name: 'Mano', note: 'Delivery app', status: 'Coming soon' },
  { name: 'Spar Lekki', note: 'In store', status: 'Coming soon' },
];

export function StockTile({ tile, delay = 0, large }: { tile: Tile; delay?: number; large?: boolean }) {
  const body = (
    <>
      <span className={`status${tile.to || tile.href ? '' : ' soon'}`}>{tile.status}</span>
      <div><strong>{tile.name}</strong><small>{tile.note}</small></div>
      {(tile.to || tile.href) && <span className="go" aria-hidden="true">{tile.href ? '↗' : '→'}</span>}
    </>
  );
  const cls = `stock${large ? ' stock-lg' : ''}`;
  const style = { '--d': delay } as CSSProperties;
  if (tile.to) return <Link className={cls} to={tile.to} data-reveal style={style}>{body}</Link>;
  if (tile.href) return <a className={cls} href={tile.href} target="_blank" rel="noreferrer" data-reveal style={style}>{body}</a>;
  return <div className={`${cls} is-soon`} data-reveal style={style}>{body}</div>;
}
