import { useState } from 'react';
import { Field, Modal } from '@/components/ui/parts';
import api from '@/lib/api';

const EXAMPLE = `Habesha Kemis
Hand-woven, sizes S to XL
Price: 4500 birr

T-shirt - 650
Scarf 350 birr`;

const amount = (price, currency) => (price === null ? 'no price' : `${Number(price).toLocaleString()} ${currency}`);
const plural = (n) => `${n} ${n === 1 ? 'product' : 'products'}`;

function noteFor(row) {
  const notes = [row.note && `${row.note}.`];
  if (row.existing) {
    notes.push(row.price !== '' && Number(row.price) !== Number(row.existing.price ?? NaN)
      ? `Already in your list with ${amount(row.existing.price, row.existing.currency)}. Tick it to change the price.` : 'Already in your list.');
  } else if (row.price === '') notes.push('Without a price, the AI tells customers to ask you.');
  return notes.filter(Boolean).join(' ');
}

function Row({ row, onChange }) {
  const note = noteFor(row);
  return (
    <li className="bz-import-row">
      <input type="checkbox" checked={row.chosen} onChange={(e) => onChange({ chosen: e.target.checked })} aria-label={`Save ${row.name}`} />
      <input className="bz-input" value={row.name} maxLength={255} onChange={(e) => onChange({ name: e.target.value })} aria-label="Name" />
      <input className="bz-input" type="number" min="0" step="0.01" inputMode="decimal" value={row.price} onChange={(e) => onChange({ price: e.target.value })} placeholder="Price" aria-label={`Price of ${row.name} in ${row.currency}`} />
      <span className="bz-text-sm bz-text-secondary">{row.currency}</span>
      <div className="bz-import-more bz-text-sm">
        {note && <div className={row.note ? 'bz-import-warn' : 'bz-text-secondary'}>{note}</div>}
        {row.description && <div className="bz-text-secondary bz-clip" title={row.description}>{row.description}</div>}
        <label className="bz-checkbox-row"><input type="checkbox" checked={row.is_available} onChange={(e) => onChange({ is_available: e.target.checked })} /> Available</label>
      </div>
    </li>
  );
}

/** Paste posts or a price list, check what was found, save it all at once. */
export default function ImportModal({ onClose, onSaved }) {
  const [text, setText] = useState('');
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosen = rows?.filter((r) => r.chosen) || [];

  const run = async (e, action) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    }
    setBusy(false);
  };

  const read = (e) => run(e, async () => {
    const { data } = await api.post('/products/read', { text });
    if (!data.data.length) {
      setError('No products found. Write each product with its price, as in the example.');
      return;
    }
    setRows(data.data.map((p, i) => ({ ...p, id: i, price: p.price ?? '', chosen: !p.existing && !p.note?.startsWith('May not') })));
  });

  const save = (e) => run(e, async () => {
    const { data } = await api.post('/products/import', {
      products: chosen.map(({ name, description, price, currency, is_available }) => ({ name, description, currency, is_available, price: price === '' ? null : Number(price) })),
    });
    const { added, updated } = data.data;
    onSaved([added && `${plural(added)} added.`, updated && `${plural(updated)} updated.`].filter(Boolean).join(' '));
  });

  // Escape or Back must not throw away what was pasted or corrected.
  const close = () => { if ((!text.trim() && !rows) || window.confirm('Close without saving?')) onClose(); };

  return (
    <Modal title={rows ? 'Check your products' : 'Paste your products'} onClose={close}>
      {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {!rows ? (
        <form onSubmit={read}>
          <div className="bz-modal-body">
            <p className="bz-text-secondary">Copy posts from your Telegram channel, or a price list, and paste them here. Amharic and English both work.</p>
            <Field label="Posts or price list">
              <textarea className="bz-textarea" rows={11} value={text} maxLength={60000} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} />
            </Field>
          </div>
          <div className="bz-modal-footer">
            <button type="button" className="bz-btn bz-btn--ghost" onClick={close}>Cancel</button>
            <button type="submit" className="bz-btn bz-btn--primary" disabled={busy || !text.trim()}>{busy ? 'Reading…' : 'Find products'}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={save}>
          <p className="bz-text-secondary">Found {plural(rows.length)}. Check the names and prices: the AI tells customers exactly this.</p>
          <ul className="bz-import">
            {rows.map((row) => <Row key={row.id} row={row} onChange={(change) => setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, ...change } : r)))} />)}
          </ul>
          <div className="bz-modal-footer bz-import-foot">
            <button type="button" className="bz-btn bz-btn--ghost" disabled={busy} onClick={() => { setRows(null); setError(''); }}>Back</button>
            <button type="submit" className="bz-btn bz-btn--primary" disabled={busy || !chosen.length}>{busy ? 'Saving…' : `Save ${plural(chosen.length)}`}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
