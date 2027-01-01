import { PlusIcon, XIcon } from '@/components/icons/Icons';

/** A price for each place, added to an order by itself. */
export default function DeliveryAreas({ areas, currency, onChange }) {
  const set = (at, change) => onChange(areas.map((a, i) => (i === at ? { ...a, ...change } : a)));
  return (
    <fieldset className="bz-fieldset">
      <legend>Delivery price by area</legend>
      <p className="bz-text-sm bz-text-secondary">Customers choose their area when they order, and the price is added to the total. Leave the list empty if you tell the price yourself.</p>
      {areas.map((a, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 110px 32px', alignItems: 'center', gap: 8 }}>
          <input className="bz-input" maxLength={100} value={a.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="e.g. Bole" aria-label={`Area ${i + 1}`} />
          <input className="bz-input" type="number" min="0" step="0.01" inputMode="decimal" value={a.price} onChange={(e) => set(i, { price: e.target.value })} placeholder={currency === 'ETB' ? 'Birr' : currency} aria-label={`Price for area ${i + 1}`} />
          <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label={`Remove area ${i + 1}`} onClick={() => onChange(areas.filter((_, at) => at !== i))}><XIcon size={15} /></button>
        </div>
      ))}
      <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => onChange([...areas, { name: '', price: '' }])}><PlusIcon size={14} /> Add an area</button>
    </fieldset>
  );
}
