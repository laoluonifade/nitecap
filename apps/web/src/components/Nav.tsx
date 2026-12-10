import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { CONTACT, NAV_LINKS } from '../data/site';
import { useScrollFrame } from '../hooks/useScrollFrame';
import { hasFinePointer, html } from '../lib/motion';
import { Arrow, BagIcon } from './Icons';

const Roll = ({ t }: { t: string }) => <span className="roll" data-t={t}>{t}</span>;

/** Fixed nav pill (desktop) / lone hamburger (mobile) + the full-screen menu. */
export function Nav({ menuOpen, setMenuOpen }: { menuOpen: boolean; setMenuOpen: (open: boolean) => void }) {
  const [solid, setSolid] = useState(false);
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);
  const peek = useRef(false);
  const burger = useRef<HTMLButtonElement>(null);

  useScrollFrame(() => {
    const y = scrollY;
    setSolid(y > 40);
    if (!html().classList.contains('menu-open') && !peek.current) setHidden(y > lastY.current && y > 500);
    lastY.current = y;
  });

  // bring the hidden nav back when the pointer heads for the top of the window
  useEffect(() => {
    if (!hasFinePointer()) return;
    const move = (e: PointerEvent) => {
      const near = e.clientY < 110;
      if (near !== peek.current) { peek.current = near; if (near) setHidden(false); }
    };
    addEventListener('pointermove', move, { passive: true });
    return () => removeEventListener('pointermove', move);
  }, []);

  useEffect(() => {
    html().classList.toggle('menu-open', menuOpen);
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    if (!menuOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenuOpen(false); burger.current?.focus(); } };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [menuOpen, setMenuOpen]);

  const close = () => setMenuOpen(false);

  return (
    <>
      <header className={`nav${solid ? ' is-solid' : ''}${hidden ? ' is-hidden' : ''}`}>
        <Link className="nav-logo" to="/" aria-label="Nitecap home" onClick={close}>
          <img className="logo-dark" src="/brand/logo-wide-on-dark.svg" alt="Nitecap" />
          <img className="logo-light" src="/brand/logo-wide-on-light.svg" alt="" />
        </Link>
        <nav className="nav-links" aria-label="Main">
          {NAV_LINKS.map(l => <NavLink key={l.to} to={l.to}><Roll t={l.label} /></NavLink>)}
        </nav>
        <Link className="btn nav-cta" to="/order" data-magnetic="0.25"><BagIcon /> Order now</Link>
        <button
          ref={burger}
          className="burger"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="menu"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          onClick={() => setMenuOpen(!menuOpen)}
        ><span /><span /></button>
      </header>

      <div className="menu" id="menu" inert={!menuOpen} aria-hidden={!menuOpen}>
        <nav aria-label="Mobile">
          <Link to="/" onClick={close}><Roll t="Home" /></Link>
          {NAV_LINKS.map(l => <Link key={l.to} to={l.to} onClick={close}><Roll t={l.label} /></Link>)}
        </nav>
        <Link className="btn btn-whip btn-lg self-start" to="/order" onClick={close}>Order now <Arrow /></Link>
        <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-whip-dim [&_a]:no-underline">
          <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>
          <a href={CONTACT.instagram} target="_blank" rel="noopener">Instagram</a>
          <span>Lagos, Nigeria</span>
        </div>
      </div>
    </>
  );
}
