import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useReveal } from '../hooks/useReveal';
import { html, prefersReducedMotion } from '../lib/motion';
import { Cursor } from './Cursor';
import { Footer } from './Footer';
import { Loader } from './Loader';
import { Nav } from './Nav';
import { ScrollProgress } from './ScrollProgress';

/**
 * Site shell. Internal link clicks are intercepted (capture phase, before
 * react-router's own handler) so the Ebony Clay curtain can cover the page,
 * then the route changes underneath and the curtain lifts.
 */
export function Layout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useReveal();

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.hash) return;
      e.preventDefault();
      const go = () => {
        navigate(url.pathname + url.search + url.hash);
        window.scrollTo({ top: 0, behavior: 'instant' });
      };
      if (prefersReducedMotion()) { go(); return; }
      const root = html();
      root.classList.add('is-leaving');
      setTimeout(() => {
        go();
        root.classList.remove('is-leaving');
        root.classList.add('is-entering');
        setTimeout(() => root.classList.remove('is-entering'), 900);
      }, 620);
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, [navigate]);

  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Loader />
      <div className="curtain" aria-hidden="true"><img src="/brand/icon-on-dark.svg" alt="" /></div>
      <Cursor />
      <ScrollProgress />
      <Nav menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
      <main id="main"><Outlet /></main>
      <Footer />
    </>
  );
}
