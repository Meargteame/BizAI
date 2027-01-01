import { useRef, useState } from 'react';
import api from '@/lib/api';
import { Field } from '@/components/ui/parts';
import { DEFAULT_TEMPLATE, isShopTemplate, MAX_NOTICE, SHOP_DETAILS, SHOP_TEMPLATES } from '@/lib/shopTemplates';
import useLoad from '@/lib/useLoad';

/** What the shop window says and shows, whatever its design. */
function WindowForm({ business, refreshBusiness }) {
  const { data: products, loading, reload } = useLoad('/products');
  const [notice, setNotice] = useState(business?.shop_notice || '');
  const [first, setFirst] = useState(business?.shop_first_product || '');
  const [hidden, setHidden] = useState(business?.shop_hidden || []);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const edits = useRef(0); // a change made while saving is not saved yet
  const change = (set) => (value) => { set(value); setSaved(false); edits.current += 1; };

  const save = async (e) => {
    e.preventDefault();
    const before = edits.current;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      await api.put('/business', {
        shop_notice: notice,
        shop_hidden: hidden,
        // Without the list nobody can tell whether the product still exists
        ...(products && { shop_first_product: products.some((p) => p.id === first) ? first : null }),
      });
      await refreshBusiness();
      setSaved(edits.current === before);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save your shop window. Please try again.');
    }
    setSaving(false);
  };

  return (
    <form className="bz-settings-section" onSubmit={save}>
      <div>
        <h2 className="bz-settings-section-title">What customers see</h2>
        <p className="bz-settings-section-desc">For every design, and only in the shop window. Your chat page still shows your phone number, location and hours, and the AI tells them to customers.</p>
      </div>
      <div className="bz-card bz-stack">
        <Field label="Message at the top">
          <input className="bz-input" maxLength={MAX_NOTICE} value={notice} onChange={(e) => change(setNotice)(e.target.value)} placeholder="e.g. Closed for Timkat, back on Thursday" />
        </Field>
        <p className="bz-text-sm bz-text-secondary">The AI knows it too. Empty it when it is over.</p>
        <Field label="Product to show first">
          <select className="bz-select" value={products?.some((p) => p.id === first) ? first : ''} disabled={!products} onChange={(e) => change(setFirst)(e.target.value)}>
            <option value="">{products || !loading ? 'None, in order of name' : 'Loading…'}</option>
            {products?.map((p) => <option key={p.id} value={p.id}>{p.name}{p.is_available ? '' : ' (hidden)'}</option>)}
          </select>
        </Field>
        {!products && !loading && <p className="bz-text-sm">Your products could not load. <button type="button" className="bz-btn bz-btn--ghost" onClick={reload}>Try again</button></p>}
        <fieldset className="bz-fieldset">
          <legend>Show</legend>
          {SHOP_DETAILS.map((d) => (
            <label key={d.id} className="bz-checkbox-row">
              <input type="checkbox" checked={!hidden.includes(d.id)} onChange={(e) => change(setHidden)(e.target.checked ? hidden.filter((id) => id !== d.id) : [...hidden, d.id])} />
              <span>{d.name}{d.about && <small className="bz-text-secondary"> · {d.about}</small>}</span>
            </label>
          ))}
        </fieldset>
        {error && <div className="bz-error-box" role="alert">{error}</div>}
        {saved && <div className="bz-success-box" role="status">Saved</div>}
        <div className="bz-row--end"><button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
      </div>
    </form>
  );
}

/** The seller tries the designs with their own products, and chooses one. */
export default function LookTab({ business, refreshBusiness }) {
  const current = isShopTemplate(business?.shop_template) ? business.shop_template : DEFAULT_TEMPLATE;
  const [chosen, setChosen] = useState(current);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const look = SHOP_TEMPLATES.find((t) => t.id === chosen);
  const address = `/shop/${business?.slug}?look=${chosen}`;

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await api.put('/business', { shop_template: chosen });
      await refreshBusiness();
    } catch (err) {
      setError(err.response?.data?.error || 'Could not save the design. Please try again.');
    }
    setSaving(false);
  };

  return (
    <>
    <WindowForm business={business} refreshBusiness={refreshBusiness} />
    <div className="bz-looks">
      <div className="bz-stack">
        <div>
          <h2 className="bz-settings-section-title">Shop design</h2>
          <p className="bz-settings-section-desc">Tap a design to see it with your own products. Customers see it after you save.</p>
        </div>
        <div className="bz-look-list" role="group" aria-label="Designs">
          {SHOP_TEMPLATES.map((t) => (
            <button key={t.id} type="button" className="bz-look" aria-pressed={t.id === chosen} onClick={() => setChosen(t.id)}>
              <span className="bz-look-colours" aria-hidden="true">{t.colours.map((c) => <i key={c} style={{ background: c }} />)}</span>
              <span><b>{t.name}{t.id === current && <small> · in use</small>}</b><small>{t.about}</small></span>
            </button>
          ))}
        </div>
      </div>
      <div className="bz-look-preview">
        <iframe key={`${chosen} ${business?.updated_at}`} src={address} title={`${look.name}: how your shop looks`} />
        {error && <div className="bz-error-box" role="alert">{error}</div>}
        <div className="bz-row" style={{ gap: 10 }}>
          <button type="button" className="bz-btn bz-btn--primary" style={{ flex: 1 }} disabled={saving || chosen === current} onClick={save}>
            {saving ? 'Saving…' : chosen === current ? `${look.name} is in use` : `Use ${look.name}`}
          </button>
          <a className="bz-btn bz-btn--secondary" href={address} target="_blank" rel="noreferrer">Full screen</a>
        </div>
      </div>
    </div>
    </>
  );
}
