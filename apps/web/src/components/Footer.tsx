import { Link } from 'react-router';
import { CONTACT, whatsapp } from '../data/site';
import { BagIcon } from './Icons';
import { Lite, Split } from './Split';

export function Footer() {
  return (
    <footer className="footer">
      <div className="footer-cta">
        <Split>Make it <br /><Lite>a Nitecap.</Lite></Split>
        <Link className="orb" to="/order" data-magnetic="0.4" aria-label="Order now">
          <svg className="ring" viewBox="0 0 120 120" aria-hidden="true">
            <defs><path id="orbc" d="M60,60 m-50,0 a50,50 0 1,1 100,0 a50,50 0 1,1 -100,0" /></defs>
            <text><textPath href="#orbc" textLength="310" lengthAdjust="spacing">Order a Nitecap · Order a Nitecap ·</textPath></text>
          </svg>
          <BagIcon />
        </Link>
      </div>
      <div className="footer-grid">
        <div>
          <img className="mb-[18px] w-[54px]" src="/brand/icon-on-dark.svg" alt="" />
          <p>Ready-to-drink cocktails &amp; mocktails, made in Lagos. Good drinks. Good stories. Questionable decisions.</p>
        </div>
        <div>
          <h4>Explore</h4>
          <ul>
            <li><Link to="/flavours">Flavours</Link></li>
            <li><Link to="/events">Events</Link></li>
            <li><Link to="/stores">Where to buy</Link></li>
            <li><Link to="/order">Order</Link></li>
          </ul>
        </div>
        <div>
          <h4>Say hi</h4>
          <ul>
            <li><a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></li>
            <li><a href={whatsapp()}>{CONTACT.phoneDisplay}</a></li>
          </ul>
        </div>
        <div>
          <h4>Follow</h4>
          <ul>
            <li><a href={CONTACT.instagram} target="_blank" rel="noopener">Instagram</a></li>
            <li><a href={CONTACT.x} target="_blank" rel="noopener">X / Twitter</a></li>
          </ul>
        </div>
      </div>
      <div className="footer-logo"><img src="/brand/logo-wide-on-dark.svg" alt="Nitecap" loading="lazy" /></div>
      <div className="footer-base"><span>© {new Date().getFullYear()} Nitecap. Better than a buzz.</span><span>Please drink responsibly · 18+</span></div>
    </footer>
  );
}
