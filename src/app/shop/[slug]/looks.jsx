import { useRef } from 'react';
import Link from 'next/link';
import { MapPinIcon, MessagesIcon, PhoneIcon } from '@/components/icons/Icons';
import { initial, phoneLink, Picture } from './parts';

/** What each template is made of. Colours, type and the card's layout are in shop-looks.css. */
const font = (family) => `https://fonts.googleapis.com/css2?family=${family}&display=swap`;
export const LOOKS = {
  pop: { Hero: FloatsHero },
  catalogue: { Hero: BarHero, sort: true },
  gallery: { Hero: FanHero },
  soft: { Hero: BarHero, sort: true },
  story: { Hero: StoryHero, ending: true },
  studio: { Hero: StaggerHero, ending: true, font: font('Montserrat:wght@500;700;800') },
  class: { Hero: StaggerHero, ending: true, font: font('Outfit:wght@400;500;600') },
  pulse: { Hero: FanHero, ending: true },
  clip: { Hero: PhotoHero, font: font('Onest:wght@400;600;800') },
  loud: { Hero: LoudHero, font: font('Archivo:wdth,wght@125,500;125,900') },
  night: { Hero: BarHero, views: true, thumb: true, rail: true, font: font('Barlow+Condensed:wght@500;600') },
  menu: { Hero: ProfileHero },
  burst: { Hero: BurstHero, ending: true, font: font('Unbounded:wght@400;600') },
  bakery: { Hero: CounterHero, faqs: true, wordmark: true, font: font('Lilita+One') },
  lookbook: { Hero: MosaicHero, font: font('Urbanist:wght@500;700;800') },
};
export const TONES = 5; // --t0 to --t4 in shop-looks.css

export const Arrow = () => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8" /></svg>;
const Sparkle = ({ className }) => <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0c.9 7.6 3.4 11.1 12 12-8.600.9-11.100 4.400-12 12-.9-7.600-3.400-11.100-12-12 8.600-.9 11.100-4.400 12-12Z" /></svg>;
const Burst = ({ className }) => <svg className={className} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3.200" aria-hidden="true"><path d="M12 1v22M1 12h22M4.200 4.200l15.600 15.600M19.800 4.200 4.200 19.800" /></svg>;
const Scribble = ({ className }) => <svg className={className} viewBox="0 0 100 80" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 62C22 20 44 2 50 14c6 13-24 46-12 56 11 8 30-22 50-30M68 32l22 6-10 21" /></svg>;
const Loop = ({ className }) => <svg className={className} viewBox="0 0 100 80" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 34C20 4 74-2 86 24c8 19-12 36-38 44M62 48 46 69l24 7" /></svg>;

const Logo = ({ business }) => <span className="sh-logo" aria-hidden="true">{initial(business.name)}</span>;
const ChatLink = ({ chat }) => chat && <Link className="sh-dark" href={chat} scroll={false}>Chat with us</Link>;
const Nav = ({ business, chat }) => <div className="sh-nav"><Logo business={business} /><ChatLink chat={chat} /></div>;
const Browse = ({ products, onBrowse }) => products.length > 0 && <button type="button" className="sh-dark sh-browse" onClick={onBrowse}><span>Browse products</span><i><Arrow /></i></button>;
const About = ({ business }) => business.description && <p>{business.description}</p>;
/** Decoration: the same products are in the list below. */
const Tile = ({ product, index, className, children }) => <span aria-hidden="true" className={`${className} sh-tone${index % TONES}`}><Picture product={product} />{children}</span>;

/** "Lucy" and "Coffee", so that a template can give them two colours. */
function split(name) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? [first, rest.join(' ')] : ['', first];
}

function FloatsHero({ business, products, chat, onBrowse }) {
  return (
    <>
      <Nav business={business} chat={chat} />
      {products.length > 1 && <div className="sh-floats" aria-hidden="true">{products.slice(0, 4).map((p, i) => <Tile key={p.id} product={p} index={i} className="sh-float" />)}</div>}
      <div className="sh-intro"><h1>{business.name}</h1><About business={business} /><Browse products={products} onBrowse={onBrowse} /></div>
    </>
  );
}

function BarHero({ business, status, chat }) {
  return (
    <div className="sh-bar">
      <Logo business={business} />
      <div className="sh-intro"><h1>{business.name}</h1><About business={business} /></div>
      {status && <span className="sh-status">{status.text}</span>}
      <ChatLink chat={chat} />
    </div>
  );
}

function FanHero({ business, products, status, chat, onBrowse }) {
  const shown = products.slice(0, 5);
  return (
    <>
      <Nav business={business} chat={chat} />
      <div className="sh-intro">
        {status && <span className="sh-status">{status.text}</span>}
        {business.business_type && <span className="sh-kind">{business.business_type}</span>}
        <h1>{business.name}</h1><About business={business} /><Browse products={products} onBrowse={onBrowse} />
      </div>
      {shown.length > 1 && (
        <div className="sh-fan" aria-hidden="true">
          {shown.map((p, i) => <Tile key={p.id} product={p} index={i} className="sh-leaf"><em>{p.name}</em></Tile>)}
        </div>
      )}
    </>
  );
}

function StoryHero({ business, products, chat, onBrowse }) {
  const [first, rest] = split(business.name);
  return (
    <>
      <Nav business={business} chat={chat} />
      <div className="sh-intro">
        {business.business_type && <span className="sh-kind">{business.business_type}</span>}
        <h1>{first && <><em>{first}</em> </>}{rest}</h1><About business={business} /><Browse products={products} onBrowse={onBrowse} />
      </div>
    </>
  );
}

/** A name with a pill between its words, facts about the shop, and a strip of tiles that can be moved and tapped. */
function StaggerHero({ business, products, categories, chat, onBrowse, onOpen }) {
  const strip = useRef(null);
  const [first, rest] = split(business.name);
  const move = (direction) => strip.current.scrollBy({ left: direction * 220 });
  return (
    <>
      <Nav business={business} chat={chat} />
      <Burst className="sh-deco sh-deco--burst" /><Sparkle className="sh-deco sh-deco--a" /><Sparkle className="sh-deco sh-deco--b" />
      <div className="sh-intro"><h1>{first && <>{first} <i className="sh-pill" aria-hidden="true"><Arrow /><Sparkle /></i> </>}{rest}</h1><About business={business} /></div>
      {products.length > 0 && (
        <>
          <div className="sh-facts">
            <p>To choose from<b>{products.length} {products.length === 1 ? 'product' : 'products'}</b>{categories.length > 1 && <b>{categories.length} categories</b>}</p>
            <Browse products={products} onBrowse={onBrowse} />
          </div>
          <div className="sh-strip">
            <button type="button" aria-label="Move back" onClick={() => move(-1)}>←</button>
            <div ref={strip}>
              {products.slice(0, 5).map((p, i) => <button type="button" key={p.id} aria-label={p.name} className={`sh-tone${i % TONES}`} onClick={() => onOpen(p.id)}><Picture product={p} /></button>)}
            </div>
            <button type="button" aria-label="Move on" onClick={() => move(1)}>→</button>
          </div>
        </>
      )}
    </>
  );
}

function PhotoHero({ business, products, status, chat, onBrowse }) {
  const star = products.find((p) => p.image_url) || products[0];
  return (
    <>
      <Nav business={business} chat={chat} />
      <div className="sh-split">
        <div className="sh-intro"><h1>{business.name}</h1><About business={business} /><Browse products={products} onBrowse={onBrowse} /></div>
        {star && (
          <div className="sh-photo">
            <svg aria-hidden="true" viewBox="0 0 300 240" fill="none" stroke="currentColor" strokeWidth="34" strokeLinecap="round"><path d="M20 90C70 10 190 0 170 70 150 130 20 150 50 196c34 46 130-60 230-76" /></svg>
            <Tile product={star} index={0} className="sh-snap" /><em aria-hidden={status ? undefined : true}>{status?.text || star.name}</em>
          </div>
        )}
      </div>
    </>
  );
}

function LoudHero({ business, products, chat, onBrowse }) {
  return (
    <>
      <Nav business={business} chat={chat} />
      <div className="sh-shout">
        <h1 style={{ '--longest': Math.max(5, ...business.name.split(/\s+/).map((w) => w.length)) }}>{business.name}</h1>
        {products.length > 1 && products.slice(0, 2).map((p, i) => <span key={p.id} className={`sh-glass sh-glass--${i}`} aria-hidden="true"><Picture product={p} /><em>{p.name}</em></span>)}
        <Loop className="sh-deco sh-deco--a" /><Scribble className="sh-deco sh-deco--b" />
      </div>
      <div className="sh-intro"><About business={business} /><Browse products={products} onBrowse={onBrowse} /></div>
    </>
  );
}

/** A star with many points, drawn around the middle of a 200 by 200 picture. */
const STAR = Array.from({ length: 48 }, (_, i) => {
  const r = i % 2 ? 62 : 98;
  const a = (i * Math.PI) / 24;
  return `${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');
const Star = ({ className }) => <svg className={className} viewBox="0 0 200 200" fill="currentColor" aria-hidden="true"><polygon points={STAR} /></svg>;

function BurstHero({ business, products, chat, onBrowse }) {
  const [first, rest] = split(business.name);
  const star = products.find((p) => p.image_url) || products[0];
  return (
    <>
      <Nav business={business} chat={chat} />
      <div className="sh-split">
        <div className="sh-intro"><h1>{first && <>{first} </>}<em>{rest}</em></h1><About business={business} /><Browse products={products} onBrowse={onBrowse} /></div>
        {star && <div className="sh-sun" aria-hidden="true"><Star /><Tile product={star} index={0} className="sh-snap" /></div>}
      </div>
    </>
  );
}

function CounterHero({ business, products, status, chat, onBrowse }) {
  const star = products.find((p) => p.image_url) || products[0];
  return (
    <>
      <Nav business={business} chat={chat} />
      <div className="sh-counter">
        <h1>{business.name}</h1>
        {star && <Tile product={star} index={0} className="sh-plate" />}
        {status && <span className="sh-status">{status.text}</span>}
        <div className="sh-intro"><Browse products={products} onBrowse={onBrowse} /><About business={business} /></div>
      </div>
    </>
  );
}

function MosaicHero({ business, products, chat, onBrowse }) {
  const shown = products.slice(0, products.length >= 7 ? 7 : 5);
  return (
    <>
      <Nav business={business} chat={chat} />
      <Sparkle className="sh-deco sh-deco--a" /><Burst className="sh-deco sh-deco--b" />
      <div className="sh-intro">
        {business.business_type && <span className="sh-kind">{business.business_type}</span>}
        <h1>{business.name}</h1><About business={business} />
      </div>
      {shown.length > 1 && <div className={`sh-wall sh-wall--${shown.length}`} aria-hidden="true">{shown.map((p, i) => <Tile key={p.id} product={p} index={i} className="sh-brick" />)}</div>}
      <div className="sh-intro"><Browse products={products} onBrowse={onBrowse} /></div>
    </>
  );
}

/** What the seller answered already. */
export function Questions({ faqs }) {
  if (!faqs?.length) return null;
  return (
    <section className="sh-faqs">
      <h2>Good to know</h2>
      <div>{faqs.slice(0, 8).map((f) => <details key={f.id}><summary>{f.question}</summary><p>{f.answer}</p></details>)}</div>
    </section>
  );
}

function ProfileHero({ business, status, chat }) {
  return (
    <>
      <div className="sh-cover" aria-hidden="true" />
      <Logo business={business} />
      <div className="sh-intro">
        <h1>{business.name}</h1>{status && <span className="sh-status">{status.text}</span>}
        <span className="sh-handle">@{business.slug}</span>
        {business.business_type && <span className="sh-kind">{business.business_type}</span>}
        <About business={business} />
      </div>
      <ChatLink chat={chat} />
    </>
  );
}

/** The last words of some templates lead to the chat. */
export function Ending({ chat }) {
  if (!chat) return null;
  return (
    <section className="sh-end">
      <h2>Not sure which one? <em>Just ask.</em></h2>
      <Link className="sh-dark" href={chat} scroll={false}>Chat with us</Link>
    </section>
  );
}

export function Rail({ business, chat }) {
  const phone = phoneLink(business.phone);
  if (!chat && !phone) return null;
  return (
    <nav className="sh-rail" aria-label="Contact">
      {chat && <Link href={chat} scroll={false} aria-label="Chat with us"><MessagesIcon size={20} /></Link>}
      {phone && <a href={phone} aria-label="Call the shop"><PhoneIcon size={20} /></a>}
    </nav>
  );
}

export function Foot({ business, wordmark }) {
  const phone = phoneLink(business.phone);
  return (
    <footer className="sh-foot">
      <div className="sh-wrap">
        <strong className={wordmark ? 'sh-wordmark' : undefined} style={wordmark ? { '--letters': Math.max(6, business.name.length) } : undefined}>{business.name}</strong>
        {business.location && <p><MapPinIcon size={15} />{business.location}</p>}
        {business.phone && <p><PhoneIcon size={15} />{phone ? <a href={phone}>{business.phone}</a> : business.phone}</p>}
        {business.delivery_info && <p>{business.delivery_info}</p>}
        <p className="sh-by">Powered by Sellumi.ai · <Link href="/privacy" target="_blank">Privacy</Link></p>
      </div>
    </footer>
  );
}
