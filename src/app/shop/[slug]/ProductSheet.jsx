import { useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { MAX_QUANTITY } from '@/lib/cart';
import Gallery from './Gallery';
import { BottomSheet, cardPrice, formatPrice, isSoldOut, Stepper } from './parts';

/** One product, with what the customer can do about it. `telegram` is undefined until Telegram's script has run. */
export default function ProductSheet({ product, slug, telegram, canOrder, lines, onAdd, onClose, onAsk }) {
  const options = product.options || [];
  const [optionId, setOptionId] = useState(options.length === 1 && options[0].is_available ? options[0].id : null);
  const [quantity, setQuantity] = useState(1);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [isWaiting, setWaiting] = useState(false); // the bot cannot write to the customer yet
  const option = options.find((o) => o.id === optionId);
  const price = option?.price ?? product.price;
  const soldOut = isSoldOut(product);
  const left = (option || product).left;
  const inOrder = lines.find((l) => l.product_id === product.id && l.option_id === (option?.id || null))?.quantity || 0;
  const most = (left ?? MAX_QUANTITY) - inOrder;
  const wanted = Math.min(quantity, most); // another size can have fewer

  const add = () => {
    if (options.length && !option) { setError('Please choose one first.'); return; }
    onAdd({ product_id: product.id, option_id: option?.id || null, quantity: wanted });
  };

  /** The bot asks in the chat what they would like to know. */
  const ask = async () => {
    setSending(true);
    setError('');
    try {
      const { data } = await api.post(`/public/shop/${slug}/ask`, { init_data: telegram.initData, product_id: product.id });
      if (data.data.sent) { telegram.close(); return; }
      setWaiting(true);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not send your request. Check your internet and try again.');
    }
    setSending(false);
  };

  const quiet = canOrder && !soldOut ? 'sh-btn sh-btn--quiet' : 'sh-btn';
  return (
    <BottomSheet titleId="sh-sheet-name" telegram={telegram} onClose={onClose}>
      <Gallery product={product} />
      <h2 id="sh-sheet-name">{product.name}</h2>
      <strong className="sh-price">{option ? formatPrice(price, product.currency) : cardPrice(product)}</strong>
      {product.description && <p>{product.description}</p>}
      {options.length > 0 && (
        <div className="sh-options" role="group" aria-label="Choose one">
          {options.map((o) => (
            <button key={o.id} type="button" aria-pressed={o.id === optionId} disabled={!o.is_available} onClick={() => { setOptionId(o.id); setError(''); }}>
              {o.name}{!o.is_available && <small> · sold out</small>}
            </button>
          ))}
        </div>
      )}
      {left && <p className="sh-hint" role="status">Only {left} left{inOrder > 0 && `, ${most > 0 ? inOrder : 'all'} in your order already`}</p>}
      <div role="alert">{error && <p className="sh-error">{error}</p>}</div>
      {isWaiting && <p className="sh-note" role="status">Press Start in the chat first, so that the shop can answer you.</p>}
      <div className="sh-actions">
        {canOrder && !soldOut && !isWaiting && most > 0 && (
          <div className="sh-add">
            <Stepper name={product.name} value={wanted} max={most} onChange={setQuantity} />
            <button type="button" className="sh-btn" onClick={add}>Add{price !== null && price !== '' ? ` · ${formatPrice(price * wanted, product.currency)}` : ' to my order'}</button>
          </div>
        )}
        {telegram && (telegram.initData ? (
          <button type="button" className={isWaiting ? 'sh-btn' : quiet} disabled={sending} onClick={() => (isWaiting ? telegram.close() : ask())}>
            {isWaiting ? 'Back to the chat' : sending ? 'Sending…' : 'Ask a question'}
          </button>
        ) : <Link className={quiet} href={`/shop/${slug}?chat=1&product=${product.id}`} scroll={false} onClick={onAsk}>Ask a question</Link>)}
      </div>
    </BottomSheet>
  );
}
