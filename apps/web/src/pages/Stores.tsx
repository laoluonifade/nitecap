import { CtaBand } from '../components/CtaBand';
import { Arrow } from '../components/Icons';
import { PageHero } from '../components/PageHero';
import { Lite } from '../components/Split';
import { STOCKISTS, StockTile } from '../components/StockTile';
import { whatsapp } from '../data/site';
import { useTitle } from '../hooks/useTitle';

export default function Stores() {
  useTitle('Where to buy — Nitecap', 'Order Nitecap direct, on Chowdeck, or find it in stores across Lagos.');
  return (
    <>
      <PageHero
        title={<>Grab 'em <Lite>everywhere.</Lite></>}
        lede="Order direct from us, or find Nitecap on delivery partners and in stores across Lagos. More spots pouring soon."
        photo={{ src: '/photos/gift-bags.jpg', alt: 'Nitecap branded gift bags' }}
      />
      <section className="section on-light" aria-label="Retailers">
        <div className="grid grid-cols-1 gap-5 min-[701px]:grid-cols-2">
          {STOCKISTS('Delivery across Lagos').map((t, i) => <StockTile key={t.name} tile={t} delay={(i % 2) * 0.1} large />)}
        </div>
      </section>
      <CtaBand>
        <div>
          <h2>Stock Nitecap <span className="lite">at your spot.</span></h2>
          <p className="mt-3.5 max-w-[440px]">Run a bar, lounge, store or delivery service? Let's talk wholesale.</p>
        </div>
        <a className="btn btn-whip btn-lg" href={whatsapp("Hi Nitecap! I'd like to stock Nitecap at my business.")} data-magnetic>Talk to us <Arrow /></a>
      </CtaBand>
    </>
  );
}
