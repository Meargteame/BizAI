import { useState } from 'react';
import api from '@/lib/api';
import { DEFAULT_TEMPLATE, isShopTemplate, SHOP_TEMPLATES } from '@/lib/shopTemplates';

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
        <iframe key={chosen} src={address} title={`${look.name}: how your shop looks`} />
        {error && <div className="bz-error-box" role="alert">{error}</div>}
        <div className="bz-row" style={{ gap: 10 }}>
          <button type="button" className="bz-btn bz-btn--primary" style={{ flex: 1 }} disabled={saving || chosen === current} onClick={save}>
            {saving ? 'Saving…' : chosen === current ? `${look.name} is in use` : `Use ${look.name}`}
          </button>
          <a className="bz-btn bz-btn--secondary" href={address} target="_blank" rel="noreferrer">Full screen</a>
        </div>
      </div>
    </div>
  );
}
