import { useEffect, useRef, useState } from 'react';

export function formatPrice(price, currency) {
  if (price === null || price === undefined || price === '') return 'Ask for the price';
  return `${Number(price).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${!currency || currency === 'ETB' ? 'Birr' : currency}`;
}

/** The first letter. An emoji is two characters long. */
export const initial = (name) => [...name.trim()][0]?.toUpperCase();

function pricesOf(product) {
  const options = product.options?.filter((o) => o.is_available) || [];
  return (options.length ? options.map((o) => o.price ?? product.price) : [product.price]).filter((p) => p !== null && p !== undefined && p !== '').map(Number);
}

/** Infinity without a price. */
export const lowestPrice = (product) => Math.min(...pricesOf(product));

/** Free text such as "0911 22 33 44 / 0922 33 44 55": the first number, or null. */
export function phoneLink(phone) {
  const number = (phone || '').split(/[,;/|]| or /)[0].replace(/[^+\d]/g, '');
  return number ? `tel:${number}` : null;
}

/** What a card shows: "from 900 Birr" when the sizes have different prices. */
export function cardPrice(product) {
  const prices = pricesOf(product);
  if (!prices.length) return formatPrice(null);
  const lowest = Math.min(...prices);
  return `${Math.max(...prices) > lowest ? 'from ' : ''}${formatPrice(lowest, product.currency)}`;
}

/** Every size or colour is sold out. */
export const isSoldOut = (product) => product.options?.length > 0 && !product.options.some((o) => o.is_available);

/** The product's picture, or its first letter when there is none or it does not load. */
export function Picture({ product, alt = '' }) {
  const [broken, setBroken] = useState(false);
  if (!product.image_url || broken) return <span className="sh-picture" aria-hidden="true">{initial(product.name)}</span>;
  return <img className="sh-picture" src={product.image_url} alt={alt} loading="lazy" onError={() => setBroken(true)} />;
}

export function Stepper({ name, value, min = 1, max, onChange }) {
  return (
    <div className="sh-stepper" role="group" aria-label={`How many: ${name}`}>
      <button type="button" aria-label={value > min || min > 0 ? 'One less' : 'Remove'} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

/** A panel from the bottom of the screen. Telegram's own back button closes it instead of the whole shop. */
export function BottomSheet({ titleId, telegram, onClose, children }) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  useEffect(() => {
    const back = telegram?.BackButton;
    if (!telegram?.initData || !back) return undefined;
    back.onClick(onClose);
    back.show();
    return () => { back.offClick(onClose); back.hide(); };
  }, [telegram, onClose]);
  return (
    <dialog ref={dialog} className="sh-sheet" aria-labelledby={titleId} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}>
      <div className="sh-sheet-body">
        <button type="button" className="sh-close" aria-label="Close" onClick={onClose}>×</button>
        {children}
      </div>
    </dialog>
  );
}
