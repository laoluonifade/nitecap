import { Marquees } from '../components/Marquee';
import { useTitle } from '../hooks/useTitle';
import { AfterDark } from './home/AfterDark';
import { Hero } from './home/Hero';
import { Lineup } from './home/Lineup';
import { Manifesto } from './home/Manifesto';
import { Ritual } from './home/Ritual';
import { EventsTeaser, Stats, Stockists } from './home/Sections';

export default function Home() {
  useTitle('Nitecap — Better than a buzz');
  return (
    <>
      <Hero />
      <Marquees bands={[
        { items: ['Ready to drink', <span className="lite">No mixing</span>, 'Just serve', <span className="lite">Better than a buzz</span>] },
        { items: ['Chill', 'Crack', 'Cheers', <span className="lite">200ml</span>, 'Made in Lagos'], dots: true },
      ]} />
      <Manifesto />
      <Lineup />
      <AfterDark />
      <Ritual />
      <Stats />
      <EventsTeaser />
      <Stockists />
    </>
  );
}
