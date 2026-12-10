export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

const mq = (q: string) => typeof window !== 'undefined' && window.matchMedia(q).matches;
export const prefersReducedMotion = () => mq('(prefers-reduced-motion: reduce)');
export const hasFinePointer = () => mq('(pointer: fine)');

export const html = () => document.documentElement;

export const session = {
  get(key: string) { try { return sessionStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { sessionStorage.setItem(key, value); } catch { /* private mode */ } },
  remove(key: string) { try { sessionStorage.removeItem(key); } catch { /* private mode */ } },
};
