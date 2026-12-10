import { Link } from 'react-router';
import { Arrow } from '../components/Icons';
import { PageHero } from '../components/PageHero';
import { Lite } from '../components/Split';
import { useTitle } from '../hooks/useTitle';

export default function NotFound() {
  useTitle('Not found — Nitecap');
  return (
    <PageHero title={<>Wrong turn. <Lite>Right night.</Lite></>} lede="That page doesn't exist — but the cans do.">
      <div className="hero-actions mt-8" data-reveal>
        <Link className="btn btn-lg" to="/">Take me home <Arrow /></Link>
        <Link className="btn btn-ghost btn-lg" to="/order">Order now</Link>
      </div>
    </PageHero>
  );
}
