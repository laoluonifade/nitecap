import type { ReactNode } from 'react';

/** Rounded Ebony Clay call-to-action band at the bottom of inner pages. */
export function CtaBand({ children, stacked }: { children: ReactNode; stacked?: boolean }) {
  return (
    <div className="bg-whip px-gutter pb-[clamp(70px,8vw,110px)]">
      <section
        className={`cta-band ${stacked ? 'block' : 'flex flex-wrap items-center justify-between gap-8'}`}
        data-reveal
      >
        {children}
      </section>
    </div>
  );
}
