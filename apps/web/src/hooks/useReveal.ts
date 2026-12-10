import { useEffect } from 'react';
import { clamp, prefersReducedMotion } from '../lib/motion';

const SELECTOR = '[data-reveal], .split, [data-count], .shot, .footer-logo';

/**
 * Site-wide reveal-on-view. Sets a `data-in` attribute (not a class, so React
 * re-renders never wipe it) and runs count-ups for [data-count].
 * Watches the DOM so newly rendered sections are picked up too.
 */
export function useReveal() {
  useEffect(() => {
    const reduce = prefersReducedMotion();
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        el.setAttribute('data-in', '');
        if (el.dataset.count !== undefined) countUp(el, reduce);
        io.unobserve(el);
      }
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });

    const watched = new WeakSet<Element>();
    const scan = () => document.querySelectorAll<HTMLElement>(SELECTOR).forEach(el => {
      if (!el.hasAttribute('data-in') && !watched.has(el)) { watched.add(el); io.observe(el); }
    });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, []);
}

function countUp(el: HTMLElement, reduce: boolean) {
  const end = parseFloat(el.dataset.count ?? '0');
  const node = el.querySelector('.num') ?? el;
  if (reduce) { node.textContent = end.toLocaleString(); return; }
  const t0 = performance.now(), dur = 1600;
  const step = (now: number) => {
    const p = clamp((now - t0) / dur);
    node.textContent = Math.round(end * (1 - Math.pow(1 - p, 4))).toLocaleString();
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
