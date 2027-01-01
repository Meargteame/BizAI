'use client';

import { useCallback, useEffect, useState } from 'react';
import Script from 'next/script';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import api from '@/lib/api';
import { addLine, fillCart, setQuantity, totalOf } from '@/lib/cart';
import { saveChat } from '@/lib/chatStore';
import Checkout from './Checkout';
import ProductSheet from './ProductSheet';
import { cardPrice, formatPrice, isSoldOut, Picture } from './parts';

/** Kept until the window is closed, so that a reload does not empty it. */
const cartKey = (slug) => `sellumi_cart_${slug}`;

export default function ShopPage() {
  const { slug } = useParams();
  const params = useSearchParams();
  const router = useRouter();
  const [shop, setShop] = useState(null);
  const [problem, setProblem] = useState(''); // 'missing' or 'offline'
  const [telegram, setTelegram] = useState(); // undefined while loading
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(params.get('product')); // the product's id; "Order" under a product in Telegram leads straight to it
  const [cart, setCart] = useState([]);
  const [isCheckout, setCheckout] = useState(false);
  const [sent, setSent] = useState(null); // the order that was just sent from inside Telegram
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
      <div className="sh sh-state">
        {script}
        <h1>{problem === 'missing' ? 'Shop not found' : 'This page could not load'}</h1>
        <p>{problem === 'missing' ? 'This link may be wrong, or the shop is no longer here.' : 'Check your internet connection and try again.'}</p>
        {problem === 'offline' && <button type="button" className="sh-btn" onClick={() => window.location.reload()}>Try again</button>}
      </div>
    );
  }

  if (!shop) {
    return <div className="sh sh-state" role="status">{script}<span className="sh-spinner" />Loading…</div>;
  }

  if (sent) {
    return (
      <main className="sh sh-state">
        {script}
        <h1>Order #{sent.number} is sent</h1>
        <p>{sent.sent ? `${shop.business.name} answers you in the chat.` : `Press Start in the chat, so that ${shop.business.name} can answer you there.`}</p>
        <button type="button" className="sh-btn" onClick={() => telegram.close()}>Back to the chat</button>
      </main>
    );
  }

  const { business, products = [] } = shop;
  const canOrder = business.takes_orders !== false;
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))];
  const words = search.trim().toLowerCase();
  const found = products.filter((p) => (!category || p.category === category)
    && (!words || `${p.name} ${p.description || ''} ${p.category || ''}`.toLowerCase().includes(words)));
  const opened = products.find((p) => p.id === open);
  const lines = canOrder ? fillCart(cart, products) : [];
  const count = lines.reduce((sum, l) => sum + l.quantity, 0);
  const total = totalOf(lines);

  const orderSent = (result) => {
    changeCart([]);
    if (result.conversation_id) { // in a browser the shop answers on the chat page
      saveChat(slug, result.conversation_id);
      router.push(`/c/${slug}`);
      return;
    }
    setCheckout(false);
    if (result.sent) telegram.close();
    setSent(result);
  };

  return (
    <main className={`sh${count ? ' sh--cart' : ''}`}>
      {script}
      <header className="sh-head">
        <h1>{business.name}</h1>
        {products.length > 0 && (
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" aria-label="Search products" />
        )}
        {categories.length > 1 && (
          <div className="sh-chips" role="group" aria-label="Categories">
            {['', ...categories].map((c) => (
              <button type="button" key={c} aria-pressed={category === c} onClick={() => setCategory(c)}>{c || 'All'}</button>
            ))}
          </div>
        )}
      </header>

      {found.length > 0 ? (
        <ul className="sh-grid">
          {found.map((p) => (
            <li key={p.id}>
              <button type="button" className="sh-card" onClick={() => setOpen(p.id)}>
                <Picture product={p} />
                <b>{p.name}</b>
                <span className="sh-price">{isSoldOut(p) ? 'Sold out' : cardPrice(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sh-empty" role="status">{products.length ? 'Nothing matches your search.' : 'This shop has no products to show yet.'}</p>
      )}

      {count > 0 && (
        <button type="button" className="sh-btn sh-cart" onClick={() => setCheckout(true)}>
          <span>See my order · {count}</span>{total.price !== null && <span>{formatPrice(total.price, total.currency)}</span>}
        </button>
      )}

      {opened && (
        <ProductSheet
          key={opened.id} product={opened} slug={slug} telegram={telegram} canOrder={canOrder} onClose={closeSheet}
          onAdd={(line) => { changeCart(addLine(cart, line)); setOpen(null); }}
        />
      )}
      {isCheckout && count > 0 && (
        <Checkout
          business={business} slug={slug} telegram={telegram} lines={lines} onClose={closeCheckout} onSent={orderSent}
          onQuantity={(line, quantity) => {
            const next = setQuantity(cart, line, quantity);
            changeCart(next);
            if (!fillCart(next, products).length) setCheckout(false);
          }}
        />
      )}
    </main>
  );
}
