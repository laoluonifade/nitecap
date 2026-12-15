import { useState } from 'react';
import { Link } from 'react-router';
import { CtaBand } from '../components/CtaBand';
import { FlavourCard } from '../components/FlavourCard';
import { Arrow } from '../components/Icons';
import { Marquees } from '../components/Marquee';
import { PageHero } from '../components/PageHero';
import { Lite } from '../components/Split';
import { FLAVOURS } from '../data/site';
import { useTitle } from '../hooks/useTitle';

type Filter = 'all' | 'Cocktail' | 'Mocktail';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'Cocktail', label: 'Cocktails' }, { id: 'Mocktail', label: 'Mocktails' },
];

export default function Flavours() {
  useTitle('Flavours — Nitecap', 'Five ready-to-drink cocktails at ₦6,000 a can and one mocktail at ₦5,000.');
  const [filter, setFilter] = useState<Filter>('all');
  const [generation, setGeneration] = useState(0);
  const shown = FLAVOURS.filter(f => filter === 'all' || f.kind === filter);

  return (
    <>
      <PageHero
        title={<>Pick your kind <Lite>of trouble.</Lite></>}
        lede="Ready-to-drink cocktails and one seriously good mocktail. Consistent, chilled and ready when you are. Tap any can to add it to your basket."
        photo={{ src: '/photos/stack-and-bag.jpg', alt: 'Stacked Nitecap cans next to a branded gift bag' }}
      />
      <Marquees bands={[{ items: FLAVOURS.map(f => f.name) }]} />

      <section className="section on-light" aria-label="All flavours">
        <div className="mb-8 flex flex-wrap gap-2" role="group" aria-label="Filter flavours">
          {FILTERS.map(f => (
            <button
              key={f.id}
              type="button"
              className="filter"
              aria-pressed={filter === f.id}
              onClick={() => { setFilter(f.id); setGeneration(g => g + 1); }}
            >
              {f.label}<sup>{String(FLAVOURS.filter(x => f.id === 'all' || x.kind === f.id).length).padStart(2, '0')}</sup>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-[clamp(16px,2vw,28px)] min-[601px]:grid-cols-2 min-[1001px]:grid-cols-3">
          {shown.map((f, k) => (
            <FlavourCard
              key={`${f.id}-${generation}`}
              flavour={f}
              index={FLAVOURS.indexOf(f)}
              copy={f.description}
              className={`!w-auto ${generation ? 'pop' : ''}`}
              reveal={!generation}
              style={{ '--d': (k % 3) * 0.08, '--k': k } as React.CSSProperties}
            />
          ))}
        </div>
      </section>

      <CtaBand>
        <div>
          <h2>Mix &amp; match. <span className="lite">From ₦5,000 a can.</span></h2>
          <p className="mt-3.5 max-w-[440px]">Build a box of any flavours and pay securely with Paystack. We'll bring it to you.</p>
        </div>
        <Link className="btn btn-whip btn-lg" to="/order" data-magnetic>Order now <Arrow /></Link>
      </CtaBand>
    </>
  );
}
