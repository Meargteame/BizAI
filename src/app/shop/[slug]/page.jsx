'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Script from 'next/script';
import { useParams } from 'next/navigation';
import api from '@/lib/api';

function formatPrice({ price, currency }) {
  if (price === null || price === undefined || price === '') return 'Ask for the price';
  return `${Number(price).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${!currency || currency === 'ETB' ? 'Birr' : currency}`;
}

/** The product's picture, or its first letter when there is none or it does not load. */
function Picture({ product }) {
  const [broken, setBroken] = useState(false);
  if (!product.image_url || broken) return <span className="sh-picture" aria-hidden="true">{product.name[0]?.toUpperCase()}</span>;
  return <img className="sh-picture" src={product.image_url} alt="" loading="lazy" onError={() => setBroken(true)} />;
}

/** One product, with what the customer can do about it. `telegram` is undefined until Telegram's script has run. */
function Sheet({ product, slug, telegram, onClose }) {
  const dialog = useRef(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false); // the bot cannot write to the customer yet

  useEffect(() => { dialog.current.showModal(); }, []);

  // Telegram's own back button closes the sheet instead of the whole shop.
  useEffect(() => {
    const back = telegram?.BackButton;
    if (!telegram?.initData || !back) return;
    back.onClick(onClose);
    back.show();
    return () => { back.offClick(onClose); back.hide(); };
  }, [telegram, onClose]);

  /** `action` is "order" or "ask". The bot goes on in the chat. */
  const send = async (action) => {
    setSending(true);
    setError('');
    try {
      const { data } = await api.post(`/public/shop/${slug}/${action}`, { init_data: telegram.initData, product_id: product.id });
      if (data.data.sent) {
        telegram.close();
        return;
      }
      setWaiting(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not send your request. Check your internet and try again.');
    }
    setSending(false);
  };

  return (
    <dialog ref={dialog} className="sh-sheet" aria-labelledby="sh-sheet-name" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="sh-sheet-body">
        <button type="button" className="sh-close" aria-label="Close" onClick={onClose}>×</button>
        <Picture product={product} />
        <h2 id="sh-sheet-name">{product.name}</h2>
        <strong className="sh-price">{formatPrice(product)}</strong>
        {product.description && <p>{product.description}</p>}
        <div role="alert">{error && <p className="sh-error">{error}</p>}</div>
        {waiting && <p className="sh-note" role="status">The shop has your request. Press Start in the chat so that it can answer you.</p>}
        {telegram && (telegram.initData ? (
          <div className="sh-actions">
            {!waiting && <button type="button" className="sh-btn" onClick={() => send('order')} disabled={sending}>{sending ? 'Sending…' : 'Order'}</button>}
            <button type="button" className={waiting ? 'sh-btn' : 'sh-btn sh-btn--quiet'} disabled={sending} onClick={() => (waiting ? telegram.close() : send('ask'))}>{waiting ? 'Back to the chat' : 'Ask a question'}</button>
          </div>
        ) : (
          <div className="sh-actions">
            <Link className="sh-btn" href={`/c/${slug}?product=${product.id}`}>Chat with the shop</Link>
          </div>
        ))}
      </div>
    </dialog>
  );
}

export default function ShopPage() {
  const { slug } = useParams();
  const [shop, setShop] = useState(null);
  const [problem, setProblem] = useState(''); // 'missing' or 'offline'
  const [telegram, setTelegram] = useState(); // undefined while loading
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState(null);
  const [closeSheet] = useState(() => () => setOpen(null)); // stays the same, for Telegram's back button

  useEffect(() => {
    api.get(`/public/business/${slug}`)
      .then(({ data }) => setShop(data.data))
      .catch((err) => setProblem(err.response?.status === 404 ? 'missing' : 'offline'));
  }, [slug]);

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

  const { business, products = [] } = shop;
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))];
  const words = search.trim().toLowerCase();
  const found = products.filter((p) => (!category || p.category === category)
    && (!words || `${p.name} ${p.description || ''} ${p.category || ''}`.toLowerCase().includes(words)));

  return (
    <main className="sh">
      {script}
      <header className="sh-head">
        <h1>{business.name}</h1>
        {products.length > 0 && (
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products" aria-label="Search products" />
        )}
        {categories.length > 1 && (
          <div className="sh-chips" aria-label="Categories">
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
              <button type="button" className="sh-card" onClick={() => setOpen(p)}>
                <Picture product={p} />
                <b>{p.name}</b>
                <span className="sh-price">{formatPrice(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sh-empty" role="status">{products.length ? 'Nothing matches your search.' : 'This shop has no products to show yet.'}</p>
      )}

      {open && <Sheet key={open.id} product={open} slug={slug} telegram={telegram} onClose={closeSheet} />}
    </main>
  );
}
