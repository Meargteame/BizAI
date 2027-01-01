'use client';

import { useRef, useState } from 'react';
import ImportModal from './ImportModal';
import ProductOptions, { addNames } from './ProductOptions';
import ProductPictures, { Thumb } from './ProductPictures';
import Layout from '@/components/layout/Layout';
import { Chips, Empty, Field, ListState, Modal, SearchBox } from '@/components/ui/parts';
import api from '@/lib/api';
import useLoad from '@/lib/useLoad';
import { PlusIcon, EditIcon, TrashIcon, PackageIcon } from '@/components/icons/Icons';

function ProductModal({ product, onClose, onSaved }) {
  const [savedId, setSavedId] = useState(product?.id);
  const editing = !!savedId;
  const typed = useRef(''); // in the box for new sizes
  const stored = useRef(false); // saved, even if its pictures were not
  const [pictures, setPictures] = useState(() => (product?.pictures || []).map((url) => ({ url }))); // see ProductPictures
  const saved = useRef(pictures.map((p) => p.url)); // the pictures the shop has now
  const [reading, setReading] = useState(false);
  const [form, setForm] = useState({
    name: product?.name || '',
    price: product?.price || '',
    currency: product?.currency || 'ETB',
    category: product?.category || '',
    description: product?.description || '',
    is_available: product?.is_available !== false,
    stock: product?.stock ?? '',
    options: product?.options || [],
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Zero is sold out, and a new number makes it available again
  const count = (stock) => setForm(f => ({ ...f, stock, ...(Number(f.stock) === 0 && f.stock !== '' && Number(stock) > 0 && { is_available: true }), ...(stock !== '' && Number(stock) === 0 && { is_available: false }) }));
  const offer = (is_available) => setForm(f => ({ ...f, is_available, ...(is_available && f.stock !== '' && Number(f.stock) === 0 && { stock: '' }) }));
  const handle = (k, v) => setForm(f => ({ ...f, [k]: v }));

  /** Removes, uploads and orders what was changed. `saved` follows each step, so pressing Save again goes on from there. */
  const savePictures = async (id) => {
    const list = [...pictures];
    const arrange = async (order) => {
      if (order.join() === saved.current?.join()) return;
      await api.put(`/products/${id}/images`, { pictures: order });
      saved.current = order;
    };
    await arrange(list.filter((p) => !p.blob).map((p) => p.url)); // removed ones first: they count against the limit
    for (const [i, picture] of list.entries()) {
      if (!picture.blob) continue;
      const { data } = await api.post(`/products/${id}/images`, picture.blob, { headers: { 'Content-Type': 'image/jpeg' } }).catch((err) => {
        saved.current = null; // it may have arrived although no answer came: the next Save arranges again, which removes it
        throw err;
      });
      list[i] = { url: data.data.url };
      saved.current = [...saved.current, data.data.url];
      setPictures((all) => all.map((p) => (p.url === picture.url ? list[i] : p)));
    }
    await arrange(list.map((p) => p.url));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setError('Name is required'); return; }
    setLoading(true);
    setError('');
    let id = savedId;
    try {
      const payload = { ...form, price: form.price === '' ? null : Number(form.price) };
      if (typed.current.trim()) payload.options = addNames(form.options, typed.current); // typed, but "Add" was not pressed
      // Only numbers that were changed here: customers may have bought some in the meantime
      const isSame = (now, before) => before && String(now ?? '') === String(before.stock ?? '');
      if (isSame(form.stock, product)) delete payload.stock;
      payload.options = payload.options.map(({ stock, ...o }) => (isSame(stock, product?.options?.find((b) => b.id === o.id)) ? o : { ...o, stock }));
      if (id) {
        await api.put(`/products/${id}`, payload);
      } else {
        const { data } = await api.post('/products', payload);
        id = data.data.id;
        setSavedId(id); // pressing Save again must not add it twice
      }
      stored.current = true;
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save product');
      setLoading(false);
      return;
    }
    try {
      await savePictures(id);
      onSaved();
    } catch (err) {
      setError(`The product is saved, but not all pictures. ${err.response?.data?.error || 'Press Save to try again.'}`);
      setLoading(false);
    }
  };

  const close = () => (stored.current ? onSaved() : onClose()); // the list must show what was saved

  return (
    <Modal title={editing ? 'Edit product' : 'Add product'} onClose={close}>
        {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 16 }}>{error}</div>}

        <form onSubmit={submit}>
          <div className="bz-modal-body">
            <Field label="Name" required>
              <input className="bz-input" value={form.name} onChange={e => handle('name', e.target.value)} placeholder="e.g. Latte Coffee" />
            </Field>

            <div className="bz-grid-2">
              <Field label="Price">
                <input className="bz-input" type="number" min="0" step="0.01" value={form.price} onChange={e => handle('price', e.target.value)} placeholder="0.00" />
              </Field>
              <Field label="Currency">
                <select className="bz-select" value={form.currency} onChange={e => handle('currency', e.target.value)}>
                  <option value="ETB">ETB (Birr)</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </Field>
            </div>

            <Field label="Category">
              <input className="bz-input" value={form.category} onChange={e => handle('category', e.target.value)} placeholder="e.g. Beverages, Food, Services" />
            </Field>

            <Field label="Description">
              <textarea className="bz-textarea" rows={3} value={form.description} onChange={e => handle('description', e.target.value)} placeholder="What is it? Who is it for?" />
            </Field>

            <ProductOptions options={form.options} onChange={options => handle('options', options)} onTyped={(text) => { typed.current = text; }} />

            {form.options.length === 0 && (
              <Field label="How many do you have?">
                <input className="bz-input" type="number" min="0" max="99999" step="1" inputMode="numeric" value={form.stock} onChange={e => count(e.target.value)} placeholder="Leave empty if you do not count" />
              </Field>
            )}

            <ProductPictures pictures={pictures} onChange={setPictures} onBusy={setReading} />

            <label className="bz-checkbox-row">
              <input type="checkbox" checked={form.is_available} onChange={e => offer(e.target.checked)} />
              <span className="bz-text-sm">Available for sale</span>
            </label>
          </div>

          <div className="bz-modal-footer">
            <button type="button" className="bz-btn bz-btn--ghost" onClick={close}>Cancel</button>
            <button type="submit" className="bz-btn bz-btn--primary" disabled={loading || reading}>
              {loading ? <span className="bz-spinner" /> : null}
              {loading ? 'Saving…' : editing ? 'Save changes' : 'Add product'}
            </button>
          </div>
        </form>
    </Modal>
  );
}

export default function ProductsPage() {
  const { data, loading, reload, setData } = useLoad('/products');
  const [modal, setModal] = useState(null); // null | 'new' | product object
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');
  const products = data || [];

  const handleDelete = async (product) => {
    if (!window.confirm(`Delete ${product.name}? This cannot be undone.`)) return;
    setError('');
    try {
      await api.delete(`/products/${product.id}`);
      setData(ps => ps.filter(p => p.id !== product.id));
    } catch {
      setError(`${product.name} could not be deleted. Please try again.`);
    }
  };

  const categories = [...new Set(products.map(p => p.category).filter(Boolean))];
  const chosen = categories.includes(category) ? category : 'all'; // the last product in it may be gone
  const word = search.trim().toLowerCase();
  const visible = products
    .filter(p => chosen === 'all' || p.category === chosen)
    .filter(p => !word || [p.name, p.description, p.category].some(t => t?.toLowerCase().includes(word)));

  return (
    <Layout
      title="Products"
      subtitle="The AI uses these to answer price questions"
      actions={
        <>
          <button type="button" className="bz-btn bz-btn--secondary" onClick={() => setImporting(true)}>Paste a list</button>
          <button type="button" className="bz-btn bz-btn--primary" onClick={() => setModal('new')} aria-label="Add product">
            <PlusIcon size={15} /> <span className="bz-hide-phone">Add product</span>
          </button>
        </>
      }
    >
      {products.length > 0 && (
        <div className="bz-toolbar">
          <Chips options={[['all', `All · ${products.length}`], ...categories.map(c => [c, c])]} value={chosen} onChange={setCategory} label="Category" />
          <SearchBox value={search} onChange={setSearch} placeholder="Search products" />
        </div>
      )}
      {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      {message && <div className="bz-success-box" role="status" style={{ marginBottom: 14 }}>{message}</div>}

      {!data ? <ListState loading={loading} onRetry={reload} /> : visible.length === 0 ? (
        <div className="bz-card">
          <Empty icon={PackageIcon} title={products.length === 0 ? 'No products yet' : 'No products match'}>
            {products.length === 0 ? 'Paste your Telegram posts or price list to add everything at once. The AI uses it to answer customers who ask about prices.' : 'Try another category or search.'}
          </Empty>
        </div>
      ) : (
        <div className="bz-table-wrap">
          <table className="bz-table">
            <thead>
              <tr><th>Name</th><th>Category</th><th>Price</th><th>Status</th><th><span className="bz-sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {visible.map(p => (
                <tr key={p.id}>
                  <td className="bz-cell-wide" style={{ width: '50%' }}>
                    <div className="bz-row">
                      <Thumb key={p.image_url} url={p.image_url} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 500 }}>{p.name}</div>
                        {p.options?.length > 0 && <div className="bz-text-sm bz-text-secondary bz-clip">{p.options.map((o, i) => <span key={o.id}>{i > 0 && ' · '}{o.is_available ? o.name : <s>{o.name}</s>}{o.stock > 0 && ` (${o.stock})`}</span>)}</div>}
                        {p.description && <div className="bz-text-sm bz-text-secondary bz-clip" title={p.description}>{p.description}</div>}
                      </div>
                    </div>
                  </td>
                  <td className={`bz-text-secondary ${p.category ? 'bz-cell-wide' : 'bz-cell-blank'}`}>{p.category || '—'}</td>
                  <td className="bz-num" style={{ fontWeight: 600 }}>{Number(p.price) ? `${Number(p.price).toLocaleString()} ${p.currency || 'ETB'}` : '—'}</td>
                  <td>
                    <span className={`bz-badge bz-badge--${p.is_available ? 'success' : 'muted'}`}>{p.options?.length > 0 || p.stock === null || p.stock === undefined ? (p.is_available ? 'Available' : 'Unavailable') : p.stock === 0 ? 'Sold out' : `${p.stock} left${p.is_available ? '' : ', hidden'}`}</span>
                  </td>
                  <td className="bz-cell-actions">
                    <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" onClick={() => setModal(p)} aria-label={`Edit ${p.name}`} title="Edit"><EditIcon size={15} /></button>
                    <button type="button" className="bz-btn bz-btn--ghost bz-btn--delete bz-btn--icon-sm" onClick={() => handleDelete(p)} aria-label={`Delete ${p.name}`} title="Delete"><TrashIcon size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {importing && (
        <ImportModal
          onClose={() => setImporting(false)}
          onSaved={(text) => { setImporting(false); setMessage(text); reload(); }}
        />
      )}

      {modal && (
        <ProductModal
          product={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); reload(); }}
        />
      )}
    </Layout>
  );
}
