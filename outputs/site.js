/* Nitecap — interaction layer. Vanilla JS, no dependencies. */
(() => {
  'use strict';
  window.__nc = true;

  const doc = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } }
  };

  const WA = 'https://wa.me/2349068555148?text=';
  // Brand palette is fixed (Ebony Clay + Papaya Whip); flavours only change copy + photography.
  const FLAVOURS = {
    mojito:  { name: 'Mojito Mood',     word: 'Mojito' },
    pine:    { name: 'Pine Express',    word: 'Pine' },
    rush:    { name: 'Strawberry Rush', word: 'Rush' },
    passion: { name: 'Passion Star',    word: 'Passion' },
    long:    { name: 'Long Nite',       word: 'Nite' }
  };

  /* ---------- WhatsApp deep links per flavour ---------- */
  $$('[data-order]').forEach(a => {
    const name = a.dataset.order;
    const msg = a.dataset.msg || (name ? `Hi Nitecap! I'd like to order ${name}.` : "Hi Nitecap! I'd like to place an order.");
    a.href = WA + encodeURIComponent(msg);
  });

  /* ---------- Loader + intro ---------- */
  const ready = () => requestAnimationFrame(() => requestAnimationFrame(() => doc.classList.add('is-ready')));
  const loader = $('.loader');
  // Plays on every full page load (refresh / direct visit); skipped for in-site page transitions.
  if (!loader || reduce || doc.classList.contains('is-entering')) {
    doc.classList.add('no-loader');
    ready();
  } else {
    const count = $('.loader-count');
    const DUR = 2500;
    const t0 = performance.now();
    const tick = now => {
      const p = clamp((now - t0) / DUR);
      if (count) count.textContent = String(Math.round(p * 100)).padStart(3, '0');
      if (p < 1) requestAnimationFrame(tick);
      else { ready(); setTimeout(() => loader.remove(), 1200); }
    };
    requestAnimationFrame(tick);
  }
  if (doc.classList.contains('is-entering')) setTimeout(() => doc.classList.remove('is-entering'), 900);

  /* ---------- Page transitions ---------- */
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || reduce || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html$|\/$/.test(url.pathname)) return;
    if (url.pathname === location.pathname && url.hash) return;
    e.preventDefault();
    store.set('nc-nav', '1');
    doc.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, 620);
  });
  window.addEventListener('pageshow', e => { if (e.persisted) doc.classList.remove('is-leaving', 'menu-open'); });

  /* ---------- Nav + menu ---------- */
  const nav = $('.nav');
  const burger = $('.burger');
  const menu = $('#menu');
  function setMenu(open) {
    doc.classList.toggle('menu-open', open);
    if (burger) { burger.setAttribute('aria-expanded', String(open)); burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
    if (menu) { menu.inert = !open; menu.setAttribute('aria-hidden', String(!open)); }
    document.body.style.overflow = open ? 'hidden' : '';
  }
  if (menu) setMenu(false);
  // Bring the hidden nav back when the pointer heads for the top of the window.
  let navPeek = false;
  if (nav && fine) {
    addEventListener('pointermove', e => {
      const near = e.clientY < 110 || nav.contains(e.target);
      if (near !== navPeek) { navPeek = near; if (near) nav.classList.remove('is-hidden'); }
    }, { passive: true });
  }
  burger?.addEventListener('click', () => setMenu(!doc.classList.contains('menu-open')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && doc.classList.contains('menu-open')) { setMenu(false); burger?.focus(); } });
  $$('#menu a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  /* ---------- Text splitting ---------- */
  function splitWords(el) {
    let i = 0;
    const walk = node => {
      Array.from(node.childNodes).forEach(n => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(t => {
            if (!t) return;
            if (/^\s+$/.test(t)) { frag.append(' '); return; }
            const w = document.createElement('span'); w.className = 'w';
            const s = document.createElement('span'); s.textContent = t; s.style.setProperty('--i', i++);
            w.append(s); frag.append(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
    };
    walk(el);
    el.classList.add('split');
  }
  $$('[data-split]').forEach(splitWords);

  // manifesto: words light up with scroll
  const words = [];
  $$('[data-words]').forEach(el => {
    const out = document.createDocumentFragment();
    const push = (text, hl) => text.split(/(\s+)/).forEach(t => {
      if (!t) return;
      if (/^\s+$/.test(t)) { out.append(' '); return; }
      const s = document.createElement('span'); s.className = 'wd' + (hl ? ' hl' : ''); s.textContent = t;
      out.append(s); words.push(s);
    });
    Array.from(el.childNodes).forEach(n => push(n.textContent, n.nodeType === 1));
    el.replaceChildren(out);
  });

  /* ---------- Reveal on view ---------- */
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('in');
      if (en.target.dataset.count !== undefined) countUp(en.target);
      io.unobserve(en.target);
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
  $$('[data-reveal], [data-split], [data-count], .shot, .footer-logo').forEach(el => io.observe(el));

  function countUp(el) {
    const end = parseFloat(el.dataset.count);
    const node = el.querySelector('.num') || el;
    if (reduce) { node.textContent = end.toLocaleString(); return; }
    const t0 = performance.now(), dur = 1600;
    const step = now => {
      const p = clamp((now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      node.textContent = Math.round(end * e).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- Cursor ---------- */
  const cursor = $('.cursor');
  if (cursor && fine && !reduce) {
    const label = $('.cursor-label', cursor);
    let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y;
    addEventListener('pointermove', e => { x = e.clientX; y = e.clientY; doc.classList.add('has-cursor'); }, { passive: true });
    document.addEventListener('pointerleave', () => doc.classList.remove('has-cursor'));
    addEventListener('pointerdown', () => doc.classList.add('cur-down'));
    addEventListener('pointerup', () => doc.classList.remove('cur-down'));
    document.addEventListener('pointerover', e => {
      const t = e.target.closest('[data-cursor], a, button, input[type="range"]');
      doc.classList.remove('cur-hover', 'cur-label');
      if (!t) return;
      if (t.dataset.cursor) { label.textContent = t.dataset.cursor; doc.classList.add('cur-label'); }
      else doc.classList.add('cur-hover');
    });
    (function loop() {
      cx += (x - cx) * 0.2; cy += (y - cy) * 0.2;
      cursor.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      requestAnimationFrame(loop);
    })();
  }

  /* ---------- Magnetic buttons ---------- */
  if (fine && !reduce) {
    $$('[data-magnetic]').forEach(el => {
      const strength = parseFloat(el.dataset.magnetic) || 0.35;
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        el.style.transform = `translate(${dx * strength}px, ${dy * strength}px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }

  /* ---------- Hero flavour cycle ---------- */
  const hero = $('.hero[data-cycle]');
  if (hero) {
    const keys = hero.dataset.cycle.split(',');
    const imgs = $$('.blob img', hero);
    const chips = $$('.chip', hero);
    const tagName = $('.flavour-tag strong', hero);
    const DUR = 5000;
    let idx = 0, timer = null, visible = true, hovering = false;

    const letters = (el, text) => {
      el.replaceChildren(...Array.from(text).map((ch, i) => {
        const s = document.createElement('span'); s.className = 'c'; s.style.setProperty('--i', i);
        s.textContent = ch === ' ' ? ' ' : ch; return s;
      }));
    };

    function show(i) {
      const prev = keys[idx];
      idx = (i + keys.length) % keys.length;
      const key = keys[idx], f = FLAVOURS[key];
      imgs.forEach(img => {
        const k = img.dataset.key;
        if (k === key) { img.classList.remove('is-leaving'); img.classList.add('is-active'); }
        else if (k === prev) {
          img.classList.remove('is-active'); img.classList.add('is-leaving');
          setTimeout(() => img.classList.remove('is-leaving'), 900);
        }
      });
      chips.forEach(c => {
        const on = c.dataset.key === key;
        c.classList.remove('is-active');
        c.setAttribute('aria-pressed', String(on));
        if (on) { void c.offsetWidth; c.classList.add('is-active'); }
      });
      if (tagName) tagName.textContent = f.name;
      schedule();
    }
    function schedule() {
      clearTimeout(timer);
      if (reduce || !visible || hovering || document.hidden) { hero.classList.add('is-paused'); return; }
      hero.classList.remove('is-paused');
      timer = setTimeout(() => show(idx + 1), DUR);
    }
    hero.style.setProperty('--dur', DUR + 'ms');
    chips.forEach(c => c.addEventListener('click', () => show(keys.indexOf(c.dataset.key))));
    const stage = $('.hero-stage', hero);
    stage?.addEventListener('pointerenter', () => { hovering = true; schedule(); });
    stage?.addEventListener('pointerleave', () => { hovering = false; schedule(); });
    stage?.addEventListener('click', () => show(idx + 1));
    document.addEventListener('visibilitychange', schedule);
    new IntersectionObserver(([en]) => { visible = en.isIntersecting; schedule(); }, { threshold: 0.2 }).observe(hero);
    if (fine && !reduce) {
      hero.addEventListener('pointermove', e => {
        hero.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3));
        hero.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3));
      });
    }
    show(0);
  }

  /* ---------- Hover peek (ritual rows) ---------- */
  const peek = $('.peek');
  if (peek && fine && !reduce) {
    const pimgs = $$('img', peek);
    let px = 0, py = 0, cx = 0, cy = 0, on = false;
    $$('.row[data-peek]').forEach(row => {
      row.addEventListener('pointerenter', () => {
        on = true; peek.classList.add('on');
        pimgs.forEach((im, i) => im.classList.toggle('on', String(i) === row.dataset.peek));
      });
      row.addEventListener('pointerleave', () => { on = false; peek.classList.remove('on'); });
    });
    addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; }, { passive: true });
    (function loop() {
      const vx = px - cx;
      cx += vx * 0.14; cy += (py - cy) * 0.14;
      const rot = clamp(vx * 0.08, -14, 14);
      peek.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%) scale(${on ? 1 : 0.4}) rotate(${on ? rot : -12}deg)`;
      requestAnimationFrame(loop);
    })();
  }

  /* ---------- Scroll engine ---------- */
  const progress = $('.progress');
  const lineup = $('.lineup');
  const track = $('.lineup-track');
  const lineupCount = $('.lineup-count');
  const expand = $$('.expand-panel');
  const parallax = $$('[data-speed]');
  const manifesto = $('[data-words]');
  const manifestoSec = manifesto && manifesto.closest('.manifesto');
  if (manifestoSec && !reduce) manifestoSec.classList.add('is-pinned');
  const heroEl = $('.hero');
  const shots = $$('.collage .shot');
  const rows = $$('.rows .row');
  let hz = false, dist = 0, lastY = scrollY;

  function measure() {
    hz = !!lineup && !reduce;
    if (lineup) {
      if (hz) {
        dist = Math.max(0, track.scrollWidth - track.clientWidth);
        lineup.style.height = (dist + innerHeight) + 'px';
      } else { lineup.style.height = ''; track.style.transform = ''; }
    }
  }

  function onScroll() {
    const y = scrollY, vh = innerHeight;
    if (progress) {
      const max = document.documentElement.scrollHeight - vh;
      progress.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : 0);
    }
    if (nav) {
      nav.classList.toggle('is-solid', y > 40);
      if (!doc.classList.contains('menu-open') && !navPeek) nav.classList.toggle('is-hidden', y > lastY && y > 500);
    }
    lastY = y;
    if (reduce) { words.forEach(w => w.classList.add('lit')); return; }

    if (manifestoSec && words.length) {
      // progress through the pinned section; leave a little hold at the end
      const r = manifestoSec.getBoundingClientRect();
      const p = clamp(-r.top / Math.max(1, r.height - vh));
      const n = words.length, span = 4;
      const t = clamp(p / 0.82) * (n + span);
      words.forEach((w, i) => w.style.setProperty('--w', clamp((t - i) / span).toFixed(3)));
      manifestoSec.style.setProperty('--mp', clamp(p / 0.82).toFixed(3));
      manifestoSec.style.setProperty('--me', clamp((p - 0.78) / 0.15).toFixed(3));
    }
    if (hz) {
      const r = lineup.getBoundingClientRect();
      const p = clamp(-r.top / (r.height - vh));
      track.style.transform = `translate3d(${(-p * dist).toFixed(1)}px,0,0)`;
      if (lineupCount) {
        const n = track.querySelectorAll('.card').length;
        lineupCount.textContent = String(Math.min(n, 1 + Math.floor(p * n))).padStart(2, '0') + ' / ' + String(n).padStart(2, '0');
      }
    }
    expand.forEach(el => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--e', clamp((vh - r.top) / (vh * 0.75)).toFixed(3));
    });
    parallax.forEach(el => {
      const r = el.getBoundingClientRect();
      const off = (r.top + r.height / 2 - vh / 2) * parseFloat(el.dataset.speed);
      el.style.setProperty('--sy', off.toFixed(1));
    });

    /* mobile-only scroll choreography */
    if (innerWidth <= 900) {
      if (heroEl) {
        const r = heroEl.getBoundingClientRect();
        heroEl.style.setProperty('--hp', clamp(-r.top / (r.height * 0.8)).toFixed(3));
      }
      shots.forEach(el => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--v', clamp((vh - r.top) / (vh * 0.55)).toFixed(3));
      });
      if (rows.length && innerWidth <= 760) {
        let best = null, bestD = Infinity;
        rows.forEach(row => {
          const r = row.getBoundingClientRect();
          const d = Math.abs(r.top + Math.min(r.height, 220) / 2 - vh * 0.45);
          if (d < bestD) { bestD = d; best = row; }
        });
        rows.forEach(row => row.classList.toggle('is-active', row === best && bestD < vh * 0.35));
      }
    }
  }

  /* lineup on mobile: mark the card snapped in the middle */
  if (track && 'IntersectionObserver' in window) {
    const centerIO = new IntersectionObserver(entries => {
      entries.forEach(en => en.target.classList.toggle('is-center', en.intersectionRatio >= 0.6));
    }, { threshold: [0, 0.6, 1] });
    track.querySelectorAll('.card, .card-end').forEach(c => centerIO.observe(c));
  }

  let ticking = false;
  addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { onScroll(); ticking = false; });
  }, { passive: true });
  addEventListener('resize', () => { measure(); onScroll(); });
  addEventListener('load', () => { measure(); onScroll(); });
  measure(); onScroll();

  /* ---------- Products filter ---------- */
  const filters = $$('.filter');
  if (filters.length) {
    const cards = $$('.grid-cards .card');
    filters.forEach(btn => btn.addEventListener('click', () => {
      const f = btn.dataset.filter;
      filters.forEach(b => { b.classList.toggle('is-active', b === btn); b.setAttribute('aria-pressed', String(b === btn)); });
      let k = 0;
      cards.forEach(c => {
        const show = f === 'all' || c.dataset.kind === f;
        c.classList.toggle('is-filtered', !show);
        c.classList.remove('pop');
        if (show) { c.style.setProperty('--k', k++); void c.offsetWidth; c.classList.add('pop'); }
      });
    }));
  }

  /* ---------- Event calculator ---------- */
  const range = $('#guests');
  if (range) {
    const naira = n => '₦' + n.toLocaleString('en-NG');
    const out = $('#guestsOut'), cansOut = $('#cansOut'), costOut = $('#costOut'), viz = $('#cansViz');
    const PRICE = 5000;
    const update = () => {
      const g = Number(range.value);
      const lo = g, hi = Math.ceil(g * 1.5);
      out.firstChild.textContent = g.toLocaleString();
      cansOut.innerHTML = `${lo.toLocaleString()}<em>–</em>${hi.toLocaleString()}`;
      costOut.textContent = `${naira(lo * PRICE)} – ${naira(hi * PRICE)}`;
      const pct = (g - range.min) / (range.max - range.min) * 100;
      range.style.setProperty('--fill', pct + '%');
      const icons = Math.round(hi / 10);
      if (viz.children.length !== icons) {
        viz.replaceChildren(...Array.from({ length: icons }, () => {
          const im = new Image(); im.src = 'brand/icon-on-dark.svg'; im.alt = ''; return im;
        }));
      }
    };
    range.addEventListener('input', update);
    update();
  }
})();
