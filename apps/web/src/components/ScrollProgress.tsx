import { useRef } from 'react';
import { useScrollFrame } from '../hooks/useScrollFrame';

export function ScrollProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useScrollFrame(() => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.current?.style.setProperty('--p', max > 0 ? (scrollY / max).toFixed(4) : '0');
  });
  return <div className="progress" ref={bar} aria-hidden="true" />;
}
