import { useEffect, useRef } from 'react';

/**
 * Calls `onFrame` at most once per animation frame on scroll/resize (and once on mount).
 * The latest callback is always used, so it can read fresh props without re-subscribing.
 */
export function useScrollFrame(onFrame: () => void, onResize?: () => void) {
  const frame = useRef(onFrame);
  const resize = useRef(onResize);
  frame.current = onFrame;
  resize.current = onResize;

  useEffect(() => {
    let ticking = false;
    const run = () => { ticking = false; frame.current(); };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(run); } };
    const onSize = () => { resize.current?.(); frame.current(); };
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onSize);
    addEventListener('load', onSize);
    onSize();
    return () => {
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onSize);
      removeEventListener('load', onSize);
    };
  }, []);
}
