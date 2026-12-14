import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { BUNDLE_TINT, FLAVOURS, bundleById, whatsapp } from '../../data/site';
import { money } from '../../lib/api';
import { prefersReducedMotion } from '../../lib/motion';
import type { Receipt } from './useCheckout';

const flavour = (id: string) => FLAVOURS.find(f => f.id === id);
const tintFor = (id: string) => flavour(id)?.tint ?? BUNDLE_TINT;
const imageFor = (id: string) => flavour(id)?.image ?? bundleById(id)?.image;

/**
 * The colours of what they bought, biggest spend first. A bundle is mixed flavours,
 * so it brings its own orange plus the whole lineup.
 */
function paletteFor(items: Receipt['items']): string[] {
  const out: string[] = [];
  const add = (c: string) => { if (!out.includes(c)) out.push(c); };
  [...items].sort((a, b) => b.price - a.price).forEach(it => {
    add(tintFor(it.id));
    if (!flavour(it.id)) FLAVOURS.forEach(f => add(f.tint));
  });
  if (!out.length) add('#fbda68');
  return out;
}

/** Every flavour they ordered joins the toast (at least two: a lone flavour or a mixed bundle borrows from the lineup). */
function cansFor(items: Receipt['items']): { id: string; image: string; tint: string }[] {
  const out: { id: string; image: string; tint: string }[] = [];
  const add = (id: string) => { const f = flavour(id); if (f && !out.some(o => o.id === f.id)) out.push({ id: f.id, image: f.image, tint: f.tint }); };
  [...items].sort((a, b) => b.price - a.price).forEach(it => add(it.id));
  if (out.length < 2) FLAVOURS.forEach(f => add(f.id));
  return out.slice(0, 6);
}

/**
 * Full-screen "order placed" moment:
 * 1. solid panels in the colours they ordered wipe up past the Nitecap logo,
 * 2. two of their cans swing in and clink, sparks + confetti fly from the clink,
 * 3. the receipt ticket slides up.
 */
export function OrderSuccess({ receipt, onDone }: { receipt: Receipt; onDone: (to: '/' | '/order') => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const reduce = prefersReducedMotion();
  const palette = useMemo(() => paletteFor(receipt.items), [receipt.items]);
  const [c1] = palette;
  const panels = palette.slice(0, 4);
  // the curtain is gone after this many seconds; everything else is timed from it
  const T = reduce ? 0 : 0.25 + panels.length * 0.14 + 0.6;
  const vars = { '--c1': c1, '--t': `${T}s` } as CSSProperties;
  const pair = useMemo(() => cansFor(receipt.items), [receipt.items]);
  // smaller cans as more join so the cluster always fits a phone
  const canSize = ['clamp(104px,30vw,136px)', 'clamp(88px,26vw,120px)', 'clamp(74px,21vw,108px)', 'clamp(64px,18vw,96px)', 'clamp(56px,15.5vw,88px)'][pair.length - 2];
  const clink = useRef<HTMLDivElement>(null);
  const confetti = useRef(palette);
  confetti.current = [...palette, ...palette, '#fdefdd']; // mostly their colours, a few cream flecks

  // lock the page, focus the dialog, a little buzz on phones
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    dialog.current?.focus({ preventScroll: true });
    if (!reduce) navigator.vibrate?.([18, 60, 28]);
    return () => { document.body.style.overflow = ''; };
  }, [reduce]);

  // confetti from the clink, then a pop from each side
  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx || reduce) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    let w = 0, h = 0;
    const size = () => { w = cv.clientWidth; h = cv.clientHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); addEventListener('resize', size);

    type Bit = { x: number; y: number; vx: number; vy: number; r: number; spin: number; a: number; c: string; shape: 0 | 1 | 2; life: number };
    const bits: Bit[] = [];
    const burst = (n: number, x: number, y: number, power: number) => {
      for (let i = 0; i < n; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = power * (0.35 + Math.random() * 0.65);
        bits.push({
          x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - power * 0.35,
          r: 4 + Math.random() * 6, spin: (Math.random() - 0.5) * 0.3, a: Math.random() * Math.PI,
          c: confetti.current[(Math.random() * confetti.current.length) | 0], shape: ((Math.random() * 3) | 0) as 0 | 1 | 2, life: 1,
        });
      }
    };
    const at = () => {
      const r = clink.current?.getBoundingClientRect();
      return r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.3 } : { x: w / 2, y: h * 0.25 };
    };
    const hit = (T + 0.55) * 1000;
    const t1 = setTimeout(() => { const p = at(); burst(140, p.x, p.y, 15); }, hit);
    const t2 = setTimeout(() => { burst(45, 0, h * 0.5, 13); burst(45, w, h * 0.5, 13); }, hit + 280);

    let raf = 0;
    const frame = () => {
      ctx.clearRect(0, 0, w, h);
      for (let i = bits.length - 1; i >= 0; i--) {
        const p = bits[i];
        p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.32; p.x += p.vx; p.y += p.vy; p.a += p.spin;
        if (p.y > h * 0.6) p.life -= 0.012;
        if (p.life <= 0 || p.y > h + 40) { bits.splice(i, 1); continue; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.c;
        if (p.shape === 0) ctx.fillRect(-p.r, -p.r * 0.4, p.r * 2, p.r * 0.8);
        else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.55, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(0, -p.r * 0.7); ctx.lineTo(p.r * 0.7, p.r * 0.6); ctx.lineTo(-p.r * 0.7, p.r * 0.6); ctx.fill(); }
        ctx.restore();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); clearTimeout(t1); clearTimeout(t2); removeEventListener('resize', size); };
  }, [reduce, T]);


  const cans = receipt.items.reduce((n, i) => n + i.quantity, 0);
  const d = (s: number) => ({ '--d': `${s}s` }) as CSSProperties;

  return createPortal(
    <div
      ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ok-title"
      className="ok-root fixed inset-0 z-[300] overflow-y-auto overscroll-contain bg-clay text-whip outline-none" style={vars}
    >
      <canvas ref={canvas} className="pointer-events-none fixed inset-0 z-[2] size-full" aria-hidden="true" />

      {/* curtain: one solid panel per colour they ordered, first colour on top */}
      {!reduce && panels.map((c, i) => (
        <div
          key={c} className="ok-panel" aria-hidden="true"
          style={{ background: c, zIndex: 10 + panels.length - i, '--pd': `${0.25 + i * 0.14}s` } as CSSProperties}
        >
          <img src="/brand/logo-stacked-on-light.svg" alt="" className={i === 0 ? 'ok-panel-logo is-first' : 'ok-panel-logo'} />
        </div>
      ))}

      <div className="relative mx-auto flex min-h-full max-w-[560px] flex-col items-center px-5 pt-[clamp(40px,8vh,88px)] pb-12 text-center">
        {/* two of their cans clink */}
        <div ref={clink} className="relative flex items-end justify-center" aria-hidden="true">
          {pair.map((c, i) => {
            // -1 … 1 across the row: left cans fly in from the left and lean right, and so on
            const pos = pair.length === 1 ? 0 : (i / (pair.length - 1)) * 2 - 1;
            const centre = Math.abs(pos) < 0.01;
            const motion = {
              '--sx': centre ? '0px' : `${Math.sign(pos) * 75}vw`, '--sy': centre ? '60vh' : `${-10 + Math.abs(pos) * 10}vh`,
              '--sr': `${pos * 70}deg`, '--cx': `${-pos * 14}px`, '--cr': `${-pos * 20}deg`,
              '--bx': `${pos * 5}px`, '--br': `${-pos * 8}deg`, '--fr': `${-pos * 11}deg`,
              '--fy': `${Math.abs(pos) * 10}px`,
              width: canSize, height: canSize, zIndex: 10 - Math.round(Math.abs(pos) * 5),
              marginInline: pair.length > 2 ? '-7px' : '-6px',
              background: c.tint, boxShadow: '0 0 0 4px var(--clay), 0 24px 50px -20px rgb(0 0 0 / 60%)',
            } as CSSProperties;
            return (
              <span key={c.id} className="ok-can relative flex-none overflow-hidden rounded-full" style={motion}>
                <img src={c.image} alt="" className="size-full object-cover" />
              </span>
            );
          })}
          <svg className="ok-sparks absolute -top-9 left-1/2 size-16 -translate-x-1/2 text-[var(--c1)]" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
            <path d="M32 26V8" /><path d="M24 28L13 14" /><path d="M40 28l11-14" /><path d="M20 36H6" /><path d="M44 36h14" />
          </svg>
        </div>

        <h2 id="ok-title" className="mt-9 text-[clamp(46px,12vw,80px)] leading-[.95]">
          <span className="ok-word" style={d(0.8)}>Your</span>{' '}
          <span className="ok-word" style={d(0.88)}>order's</span>{' '}
          <span className="ok-word lite text-[var(--c1)]" style={d(0.96)}>in.</span>
        </h2>
        <p className="ok-up mt-5 max-w-[36ch] text-[17px] leading-relaxed text-whip-dim" style={d(1.15)}>
          We'll be in touch about delivery
          {receipt.email ? <>, and your receipt is on its way to <span className="text-whip">{receipt.email}</span></> : null}.
        </p>

        {/* ticket */}
        <div className="ok-ticket mt-9 w-full overflow-hidden rounded-[22px] bg-whip text-left text-clay" style={d(1.4)}>
          {/* a band of their colours across the top of the ticket */}
          <div className="ok-band flex h-2" aria-hidden="true">
            {palette.slice(0, 7).map(c => <i key={c} className="flex-1" style={{ background: c }} />)}
          </div>
          <div className="px-5 pt-5 pb-4">
            <div className="flex items-baseline justify-between">
              <b className="serif text-[22px]">Your order</b>
              <span className="text-[13px] text-clay-soft">{cans} {cans === 1 ? 'item' : 'items'}</span>
            </div>
            <ul className="mt-3 space-y-2">
              {receipt.items.map((it, i) => (
                <li key={it.id} className="ok-line flex items-center gap-3 text-[15px]" style={d(1.6 + i * 0.08)}>
                  <span className="size-11 flex-none overflow-hidden rounded-xl shadow-[inset_0_0_0_1px_var(--line-light)]" style={{ background: tintFor(it.id) }}>
                    {imageFor(it.id) && <img src={imageFor(it.id)} alt="" className="size-full object-cover" />}
                  </span>
                  <span className="flex-1">{it.name} <span className="text-clay-soft">× {it.quantity}</span></span>
                  {it.price > 0 && <span className="tabular-nums">{money(it.price)}</span>}
                </li>
              ))}
            </ul>
            {(receipt.delivery || receipt.when) && (
              <dl className="mt-4 space-y-1.5 text-[14px]">
                {receipt.delivery && <div className="flex justify-between gap-4"><dt className="text-clay-soft">Delivery</dt><dd className="text-right">{receipt.delivery}</dd></div>}
                {receipt.when && <div className="flex justify-between gap-4"><dt className="text-clay-soft">When</dt><dd className="text-right">{receipt.when}</dd></div>}
              </dl>
            )}
          </div>
          {/* perforation */}
          <div className="mx-5 h-0 border-t-2 border-dashed border-clay/15" aria-hidden="true" />
          <div className="px-5 pt-4 pb-5">
            <div className="flex items-baseline justify-between">
              <span className="text-clay-soft">Total paid</span>
              <b className="serif text-[30px] tabular-nums">{money(receipt.charged)}</b>
            </div>
            {receipt.charged > receipt.amount && (
              <p className="mt-0.5 text-right text-xs text-clay-soft">Order {money(receipt.amount)} + Paystack fee {money(receipt.charged - receipt.amount)}</p>
            )}
          </div>
        </div>

        <div className="ok-up mt-7 flex w-full flex-col gap-2.5 sm:flex-row" style={d(1.8)}>
          <button type="button" className="btn btn-lg flex-1 [--bg:var(--whip)] [--fg:var(--clay)] [--hover-bg:var(--color-sun)]" onClick={() => onDone('/order')}>Order more</button>
          <button type="button" className="btn btn-lg btn-ghost flex-1" onClick={() => onDone('/')}>Back home</button>
        </div>
        <a
          className="ok-up mt-5 text-sm text-whip-dim underline underline-offset-4 hover:text-whip" style={d(1.9)}
          href={whatsapp(`Hi Nitecap! Question about my order ${receipt.reference}`)} target="_blank" rel="noreferrer"
        >
          Questions about your order? Chat with us on WhatsApp
        </a>
      </div>
    </div>,
    document.body,
  );
}
