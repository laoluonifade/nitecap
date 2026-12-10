import type { ReactNode } from 'react';
import { Split } from './Split';

/** Light inner-page hero with an optional photo on the right. */
export function PageHero({ title, lede, photo, children }: {
  title: ReactNode; lede: ReactNode; photo?: { src: string; alt: string }; children?: ReactNode;
}) {
  return (
    <section className={`page-hero on-light${photo ? ' with-photo' : ''}`} aria-labelledby="ph">
      <div>
        <Split as="h1" id="ph">{title}</Split>
        <p className="lede" data-reveal style={{ '--d': 0.3 } as React.CSSProperties}>{lede}</p>
        {children}
      </div>
      {photo && (
        <div className="hero-photo" data-reveal="scale" style={{ '--d': 0.2 } as React.CSSProperties}>
          <img src={photo.src} alt={photo.alt} />
        </div>
      )}
    </section>
  );
}
