/* Nitecap direct cart: lightweight storefront layer shared by home and flavours pages. */
(() => {
  'use strict';
  const KEY = 'nitecap-cart';
  const ids = {
    'Mojito Mood':'mojito-mood', 'Pine Express':'pine-express',
    'Strawberry Rush':'strawberry-rush', 'Passion Star':'passion-star',
    'Long Nite':'long-nite', 'Strawberry Bliss (mocktail)':'strawberry-bliss'
  };
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const write = cart => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch {} };
  const count = cart => Object.values(cart).reduce((n, value) => n + (Number.isInteger(value) && value > 0 ? value : 0), 0);
  const style = document.createElement('style');
  style.textContent = '.site-cart{display:inline-flex;align-items:center;gap:9px;position:relative;padding:11px 16px;border-radius:999px;background:var(--whip);color:var(--clay);font:600 14px var(--sans);text-decoration:none;white-space:nowrap;box-shadow:0 8px 28px #0002;z-index:90}.site-cart svg{width:19px;height:19px;flex:none}.site-cart-count{display:grid;place-items:center;min-width:21px;height:21px;padding:0 5px;border-radius:99px;background:var(--clay);color:var(--whip);font-size:11px}.card-order{display:inline-flex;align-items:center;gap:8px}.card-order::after{content:"+";font-size:20px;line-height:1}.site-cart:focus-visible,.card[data-order]:focus-visible{outline:3px solid var(--clay-soft);outline-offset:4px}@media(max-width:900px){.site-cart{position:fixed;right:68px;top:14px;padding:9px 12px;font-size:13px;gap:6px}.site-cart svg{width:17px;height:17px}}';
  document.head.append(style);
  const header = document.querySelector('.nav');
  if (header && !document.querySelector('.site-cart')) {
    const link = document.createElement('a'); link.className = 'site-cart'; link.href = 'order.html'; link.setAttribute('aria-label','View your cart');
    link.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 13H6L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg><span>Cart</span><span class="site-cart-count" aria-live="polite">0</span>';
    header.append(link);
  }
  function refresh() {
    const current = count(read());
    const badge = document.querySelector('.site-cart-count');
    if (badge) badge.textContent = current;
    document.querySelectorAll('[data-order]').forEach(link => {
      const name = link.dataset.order;
      if (name && ids[name]) {
        link.href = 'order.html?add=' + encodeURIComponent(ids[name]);
        const label = link.querySelector('.card-order');
        if (label && !label.dataset.cartLabel) { label.dataset.cartLabel = '1'; label.childNodes[0].textContent = 'Add to cart '; }
      } else if (!(link.closest('.footer-grid') && link.textContent.includes('+234'))) {
        link.href = 'order.html';
      }
    });
  }
  refresh();
  document.addEventListener('click', event => {
    const card = event.target.closest('a[data-order]');
    if (!card || !ids[card.dataset.order]) return;
    event.preventDefault();
    const cart = read();
    const id = ids[card.dataset.order];
    cart[id] = Math.min(1000, (Number(cart[id]) || 0) + 1);
    write(cart); refresh();
    const label = card.querySelector('.card-order');
    if (label) { const old = label.childNodes[0].textContent; label.childNodes[0].textContent = 'Added to cart '; setTimeout(() => { label.childNodes[0].textContent = old; }, 1100); }
  });
  addEventListener('storage', event => { if (event.key === KEY) refresh(); });
})();
