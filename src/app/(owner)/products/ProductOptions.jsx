import { useState } from 'react';
import { XIcon } from '@/components/icons/Icons';

/** "38, 39, 40" adds three. Those that are there already are left out. */
export function addNames(options, text) {
  const names = text.split(/[,;\n፣]+/).map((n) => n.trim().slice(0, 100)).filter(Boolean);
  const all = [...options];
  for (const name of names) if (!all.some((o) => o.name.toLowerCase() === name.toLowerCase())) all.push({ name, price: null, is_available: true });
  return all;
}

/** The sizes or colours of a product. Each can be sold out by itself. */
export default function ProductOptions({ options, onChange, onTyped }) {
  const [text, setText] = useState('');
  const type = (value) => { setText(value); onTyped(value); };
  const add = () => { onChange(addNames(options, text)); type(''); };
  const isZero = (stock) => stock !== '' && stock !== null && stock !== undefined && Number(stock) === 0;
  // Zero is sold out, and a new number makes it available again
  const count = (at, o, stock) => set(at, { stock, ...(isZero(stock) ? { is_available: false } : isZero(o.stock) && Number(stock) > 0 && { is_available: true }) });
  const toggle = (at, o) => set(at, { is_available: !o.is_available, ...(!o.is_available && isZero(o.stock) && { stock: null }) });
  const set = (at, change) => onChange(options.map((o, i) => (i === at ? { ...o, ...change } : o)));

  return (
    <div className="bz-form-group">
      <label className="bz-label" htmlFor="new-options">Sizes or colours</label>
      {options.length > 0 && (
        <ul className="bz-options">
          {options.map((o, i) => (
            <li key={o.id || o.name}>
              <span className="bz-truncate" title={o.name}>{o.name}</span>
              <input className="bz-input" type="number" min="0" step="0.01" inputMode="decimal" value={o.price ?? ''} onChange={(e) => set(i, { price: e.target.value === '' ? null : e.target.value })} placeholder="Same price" aria-label={`Own price of ${o.name}`} />
              <input className="bz-input" type="number" min="0" max="99999" step="1" inputMode="numeric" value={o.stock ?? ''} onChange={(e) => count(i, o, e.target.value)} placeholder="How many" aria-label={`How many of ${o.name} you have`} />
              <button type="button" className={`bz-btn bz-btn--sm ${o.is_available ? 'bz-btn--secondary' : 'bz-btn--ghost'}`} aria-pressed={!o.is_available} aria-label={`${o.name} is sold out`} onClick={() => toggle(i, o)}>{o.is_available ? 'In stock' : 'Sold out'}</button>
              <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label={`Remove ${o.name}`} onClick={() => onChange(options.filter((_, at) => at !== i))}><XIcon size={15} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="bz-row">
        <input id="new-options" className="bz-input" value={text} onChange={(e) => type(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) { e.preventDefault(); add(); } }} placeholder="e.g. 38, 39, 40" />
        <button type="button" className="bz-btn bz-btn--secondary" disabled={!text.trim()} onClick={add}>Add</button>
      </div>
    </div>
  );
}
