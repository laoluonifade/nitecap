import { useEffect, useRef } from 'react';
import { hasFinePointer, html, prefersReducedMotion } from '../lib/motion';

/**
 * Blend-mode cursor: ring over links/buttons, labelled disc over [data-cursor].
 * Also drives magnetic pull for [data-magnetic] elements.
 */
export function Cursor() {
  const dot = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!hasFinePointer() || prefersReducedMotion()) return;
    const root = html();
    let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y, raf = 0;
    let magnet: HTMLElement | null = null;

    const move = (e: PointerEvent) => {
      x = e.clientX; y = e.clientY; root.classList.add('has-cursor');
      const el = (e.target as Element).closest<HTMLElement>('[data-magnetic]');
      if (magnet && magnet !== el) magnet.style.transform = '';
      magnet = el;
      if (el) {
        const strength = parseFloat(el.dataset.magnetic || '') || 0.35;
        const r = el.getBoundingClientRect();
        el.style.transform = `translate(${(x - r.left - r.width / 2) * strength}px, ${(y - r.top - r.height / 2) * strength}px)`;
      }
    };
    const over = (e: PointerEvent) => {
      const t = (e.target as Element).closest<HTMLElement>('[data-cursor], a, button, input[type="range"]');
      root.classList.remove('cur-hover', 'cur-label');
      if (!t) return;
      if (t.dataset.cursor) { if (label.current) label.current.textContent = t.dataset.cursor; root.classList.add('cur-label'); }
      else root.classList.add('cur-hover');
    };
    const leave = () => root.classList.remove('has-cursor');
    const down = () => root.classList.add('cur-down');
    const up = () => root.classList.remove('cur-down');
    const loop = () => {
      cx += (x - cx) * 0.2; cy += (y - cy) * 0.2;
      if (dot.current) dot.current.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      raf = requestAnimationFrame(loop);
    };
    addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerleave', leave);
    addEventListener('pointerdown', down);
    addEventListener('pointerup', up);
    loop();
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerleave', leave);
      removeEventListener('pointerdown', down);
      removeEventListener('pointerup', up);
    };
  }, []);

  return <div className="cursor" ref={dot} aria-hidden="true"><span className="cursor-label" ref={label} /></div>;
}
