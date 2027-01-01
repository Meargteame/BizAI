'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import ShopChat from '@/components/chat/ShopChat';
import api from '@/lib/api';
import { addLine, fillCart, setQuantity, totalOf } from '@/lib/cart';
import { saveChat } from '@/lib/chatStore';
import { openStatus, shopClock } from '@/lib/ethiopianTime';
import { DEFAULT_TEMPLATE, isShopTemplate } from '@/lib/shopTemplates';
import Checkout from './Checkout';
import { Arrow, Ending, Foot, LOOKS, Questions, Rail, TONES } from './looks';
import ProductSheet from './ProductSheet';
import { cardPrice, formatPrice, isSoldOut, lowestPrice, Picture } from './parts';

/** Kept until the window is closed, so that a reload does not empty it. */
const cartKey = (slug) => `sellumi_cart_${slug}`;

const SORTS = { name: 'Name', low: 'Lowest price', high: 'Highest price' };

/** Products without a price come last, whichever way. */
function sorted(products, by) {
  if (by === 'name') return products;
  const value = (p) => { const price = lowestPrice(p); return price === Infinity || by === 'low' ? price : -price; };
  return [...products].sort((a, b) => (value(a) === value(b) ? 0 : value(a) - value(b)));
}

export default function ShopPage() {
  const { slug } = useParams();
  const params = useSearchParams();
  const router = useRouter();
  const [shop, setShop] = useState(null);
  const [problem, setProblem] = useState(''); // 'missing' or 'offline'
  const [telegram, setTelegram] = useState(); // undefined while loading
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('name');
  const [isList, setList] = useState(false);
  const isChat = params.get('chat') === '1'; // the chat lies over the products
  const asked = params.get('product'); // with the chat, what it is about
  const [open, setOpen] = useState(isChat ? null : asked); // the product's id; "Order" under a product in Telegram leads straight to it
  const [cart, setCart] = useState([]);
  const [isCheckout, setCheckout] = useState(false);
  const [sent, setSent] = useState(null); // the order that was just sent from inside Telegram
  const shelf = useRef(null);
  // The chat stays once it was opened, so that closing it loses nothing that is typed
  const [hadChat, setHadChat] = useState(isChat);
  if (isChat && !hadChat) setHadChat(true);
  const [chatNumber, setChatNumber] = useState(0); // a new one after an order, to load the chat that it went to
  const chatBox = useRef(null);
  const opener = useRef(null); // what opened the chat gets the keyboard back
  const wasShop = useRef(false); // true when the products were seen first: then closing the chat is going back
  // These stay the same, for Telegram's back button
  const closeSheet = useCallback(() => setOpen(null), []);
  const closeCheckout = useCallback(() => setCheckout(false), []);

  useEffect(() => {
    api.get(`/public/business/${slug}`)
      .then(({ data }) => {
        setShop(data.data);
        try { setCart(JSON.parse(sessionStorage.getItem(cartKey(slug))) || []); } catch { /* starts empty */ }
      })
      .catch((err) => setProblem(err.response?.status === 404 ? 'missing' : 'offline'));
  }, [slug]);

  // A connection that never delivers Telegram's script must not stop an order
  useEffect(() => {
    const timer = setTimeout(() => setTelegram((t) => t || { initData: '' }), 5000);
    return () => clearTimeout(timer);
  }, []);

  const closeChat = useCallback(() => {
    if (wasShop.current) router.back();
    else router.replace(`/shop/${slug}`, { scroll: false });
  }, [router, slug]);

  // While the chat is open, the shop behind it stays where it is
  const isLoaded = !!shop;
  useEffect(() => {
    if (!isChat) {
      wasShop.current = true;
      return undefined;
    }
    const page = document.documentElement;
    page.style.overflow = 'hidden';
    const escape = (e) => { if (e.key === 'Escape') closeChat(); };
    window.addEventListener('keydown', escape);
    chatBox.current?.focus({ preventScroll: true });
    return () => {
      page.style.overflow = '';
      window.removeEventListener('keydown', escape);
      setTimeout(() => opener.current?.focus({ preventScroll: true })); // after the shop can be used again
    };
  }, [isChat, closeChat, isLoaded]);

  const changeCart = (next) => {
    setCart(next);
    try { sessionStorage.setItem(cartKey(slug), JSON.stringify(next)); } catch { /* not allowed */ }
  };

  const telegramReady = () => {
    const app = window.Telegram?.WebApp;
    app?.ready();
    app?.expand();
    setTelegram(app || { initData: '' });
  };

  const script = <Script src="https://telegram.org/js/telegram-web-app.js" onReady={telegramReady} onError={() => setTelegram({ initData: '' })} />;

  if (problem) {
    return (
      <div className="sh sh-state sh-state--plain">
        {script}
        <h1>{problem === 'missing' ? 'Shop not found' : 'This page could not load'}</h1>
        <p>{problem === 'missing' ? 'This link may be wrong, or the shop is no longer here.' : 'Check your internet connection and try again.'}</p>
        {problem === 'offline' && <button type="button" className="sh-btn" onClick={() => window.location.reload()}>Try again</button>}
      </div>
    );
  }

  if (!shop) {
    return <div className="sh sh-state sh-state--plain" role="status">{script}<span className="sh-spinner" />Loading…</div>;
  }

  // ?look= shows another template before the seller chooses it
  const template = [params.get('look'), shop.business.shop_template, DEFAULT_TEMPLATE].find(isShopTemplate);
  const look = LOOKS[template];

  if (sent) {
    return (
      <main className={`sh sht-${template} sh-state`}>
        {script}
        {look.font && <link rel="stylesheet" href={look.font} />}
        <h1>Order #{sent.number} is sent</h1>
        <p>{sent.sent ? `${shop.business.name} answers you in the chat.` : `Press Start in the chat, so that ${shop.business.name} can answer you there.`}</p>
        <button type="button" className="sh-btn" onClick={() => telegram.close()}>Back to the chat</button>
      </main>
    );
  }

  const { business, products = [] } = shop;
  const canOrder = business.takes_orders !== false;
  const hides = (id) => business.shop_hidden?.includes(id);
  const shown = { ...business, phone: hides('phone') ? null : business.phone, location: hides('location') ? null : business.location };
  // A link to one product, and the basket, still find the others
  const visible = hides('sold_out') ? products.filter((p) => !isSoldOut(p)) : products;
  const isFirst = (p) => p.id === business.shop_first_product;
  const items = [...visible.filter(isFirst), ...visible.filter((p) => !isFirst(p))];
  const categories = [...new Set(visible.map((p) => p.category).filter(Boolean))];
  const words = search.trim().toLowerCase();
  const found = sorted(items.filter((p) => (!category || p.category === category)
    && (!words || `${p.name} ${p.description || ''} ${p.category || ''}`.toLowerCase().includes(words))), sort);
  const status = hides('hours') ? null : openStatus(business.opening_hours, shopClock());
  const chat = telegram && !telegram.initData ? `/shop/${slug}?chat=1` : null; // inside Telegram the chat is already behind the shop
  const opened = products.find((p) => p.id === open);
  const lines = canOrder ? fillCart(cart, products) : [];
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const total = totalOf(lines);

  // Not a "#products" link: Telegram keeps the customer's sign-in in that part of the address
  const showProducts = () => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    shelf.current.scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
  };

  const orderSent = (result) => {
    changeCart([]);
    if (result.conversation_id) { // in a browser the shop answers on the chat page
      saveChat(slug, result.conversation_id);
      setCheckout(false);
      setChatNumber((n) => n + 1);
      router.push(`/shop/${slug}?chat=1`, { scroll: false });
      return;
    }
    setCheckout(false);
    if (result.sent) telegram.close();
    setSent(result);
  };

  return (
    <>
    <div inert={isChat} onClickCapture={(e) => { opener.current = e.target.closest('a, button'); }} className={`sh sht-${template}${count ? ' sh--cart' : ''}${isList ? ' sh--list' : ''}`}>
      {script}
      {look.font && <link rel="stylesheet" href={look.font} />}
      {business.shop_notice && <aside className="sh-notice" aria-label="Message from the shop">{business.shop_notice}</aside>}
      <header className="sh-hero">
        <look.Hero business={shown} products={items} categories={categories} status={status} chat={chat} onBrowse={showProducts} onOpen={setOpen} />
      </header>
      {look.rail && <Rail business={shown} chat={chat} />}

      <main className="sh-shelf" ref={shelf}>
        <div className="sh-wrap">
          <h2>{category || 'Products'} <small>({found.length})</small></h2>
          {items.length > 0 && (
            <div className="sh-tools">
              {categories.length > 1 && (
                <div className="sh-chips" role="group" aria-label="Categories">
                  {['', ...categories].map((c) => (
                    <button type="button" key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c || 'All'}<small>{c ? items.filter((p) => p.category === c).length : items.length}</small></button>
                  ))}
                </div>
              )}
              <div className="sh-find">
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" aria-label="Search products" />
                {look.sort && (
                  <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
                    {Object.entries(SORTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                )}
                {look.views && <button type="button" className="sh-view" aria-pressed={isList} onClick={() => setList((v) => !v)}>List</button>}
              </div>
            </div>
          )}

          {found.length > 0 ? (
            <ul className="sh-grid">
              {found.map((p) => {
                const tone = `sh-tone${items.indexOf(p) % TONES}`;
                return (
                  <li key={p.id}>
                    <button type="button" className={`sh-card${isSoldOut(p) ? ' sh-card--out' : ''}`} onClick={() => setOpen(p.id)}>
                      <b>{p.name}</b>
                      <span className="sh-price">{isSoldOut(p) ? 'Sold out' : cardPrice(p)}</span>
                      <span className={`sh-art ${tone}`}><Picture product={p} /></span>
                      {look.thumb && <span className={`sh-thumb ${tone}`} aria-hidden="true"><Picture product={p} /></span>}
                      {p.category && <small>{p.category}</small>}
                      {p.description && <span className="sh-desc">{p.description}</span>}
                      <span className="sh-go" aria-hidden="true"><Arrow /></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="sh-empty" role="status">{items.length ? 'Nothing matches your search.' : 'This shop has no products to show yet.'}</p>
          )}
          {look.faqs && <Questions faqs={shop.faqs} />}
          {look.ending && <Ending chat={chat} />}
        </div>
      </main>

      <Foot business={shown} wordmark={look.wordmark} />

      {count > 0 && (
        <button type="button" className="sh-btn sh-cart" onClick={() => setCheckout(true)}>
          <span>See my order · {count}</span>{total.price !== null && <span>{formatPrice(total.price, total.currency)}</span>}
        </button>
      )}

      {opened && !isChat && (
        <ProductSheet
          key={opened.id} product={opened} slug={slug} telegram={telegram} canOrder={canOrder} lines={lines} onClose={closeSheet}
          onAdd={(line) => { changeCart(addLine(cart, line)); setOpen(null); }} onAsk={closeSheet}
        />
      )}
      {isCheckout && count > 0 && !isChat && (
        <Checkout
          business={business} slug={slug} telegram={telegram} lines={lines} onClose={closeCheckout} onSent={orderSent}
          onQuantity={(line, quantity) => {
            const next = setQuantity(cart, line, quantity);
            changeCart(next);
            if (!fillCart(next, products).length) setCheckout(false);
          }}
        />
      )}
    </div>
    {hadChat && (
      <div className="sh-chat" role="dialog" aria-label={`Chat with ${business.name}`} tabIndex={-1} ref={chatBox} hidden={!isChat}>
        <ShopChat key={chatNumber} slug={slug} productId={asked} onClose={closeChat} />
      </div>
    )}
    </>
  );
}
