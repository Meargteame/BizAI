import React, { useEffect, useState, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { PlusIcon, EditIcon, TrashIcon, PackageIcon } from '../components/icons/Icons';

function ProductModal({ product, onClose, onSaved }) {
  const editing = !!product?.id;
  const [form, setForm] = useState({
    name: product?.name || '',
    price: product?.price || '',
    currency: product?.currency || 'ETB',
    category: product?.category || '',
    description: product?.description || '',
    is_available: product?.is_available !== false,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handle = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setError('Name is required'); return; }
    setLoading(true);
    try {
      const payload = { ...form, price: parseFloat(form.price) || 0 };
      if (editing) {
        await api.put(`/products/${product.id}`, payload);
      } else {
        await api.post('/products', payload);
      }
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save product');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bz-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="bz-modal">
        <div className="bz-modal-header">
          <div className="bz-modal-title">{editing ? 'Edit Product' : 'Add Product'}</div>
          <button className="bz-modal-close" onClick={onClose}>×</button>
        </div>

        {error && <div className="bz-error-box" style={{ marginBottom: 16 }}>⚠ {error}</div>}

        <form onSubmit={submit}>
          <div className="bz-modal-body">
            <div className="bz-form-group">
              <label className="bz-label">Name <span className="bz-required">*</span></label>
              <input className="bz-input" value={form.name} onChange={e => handle('name', e.target.value)} placeholder="e.g. Latte Coffee" autoFocus />
            </div>

            <div className="bz-grid-2">
              <div className="bz-form-group">
                <label className="bz-label">Price</label>
                <input className="bz-input" type="number" min="0" step="0.01" value={form.price} onChange={e => handle('price', e.target.value)} placeholder="0.00" />
              </div>
              <div className="bz-form-group">
                <label className="bz-label">Currency</label>
                <select className="bz-select" value={form.currency} onChange={e => handle('currency', e.target.value)}>
                  <option value="ETB">ETB (Birr)</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                </select>
              </div>
            </div>

            <div className="bz-form-group">
              <label className="bz-label">Category</label>
              <input className="bz-input" value={form.category} onChange={e => handle('category', e.target.value)} placeholder="e.g. Beverages, Food, Services" />
            </div>

            <div className="bz-form-group">
              <label className="bz-label">Description</label>
              <textarea className="bz-textarea" rows={3} value={form.description} onChange={e => handle('description', e.target.value)} placeholder="What is it? Who is it for?" />
            </div>

            <label className="bz-checkbox-row">
              <input type="checkbox" checked={form.is_available} onChange={e => handle('is_available', e.target.checked)} />
              <span className="bz-text-sm">Available for sale</span>
            </label>
          </div>

          <div className="bz-modal-footer">
            <button type="button" className="bz-btn bz-btn--ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="bz-btn bz-btn--primary" disabled={loading}>
              {loading ? <span className="bz-spinner" /> : null}
              {loading ? 'Saving…' : editing ? 'Save changes' : 'Add product'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null); // null | 'new' | product object
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/products');
      if (data.success) setProducts(data.data?.products || data.data || []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this product? This cannot be undone.')) return;
    setDeleting(id);
    try {
      await api.delete(`/products/${id}`);
      setProducts(ps => ps.filter(p => p.id !== id));
    } catch {}
    setDeleting(null);
  };

  const onSaved = () => {
    setModal(null);
    load();
  };

  const categories = [...new Set(products.map(p => p.category).filter(Boolean))];

  return (
    <Layout
      title="Products"
      subtitle="Catalog"
      actions={
        <button className="bz-btn bz-btn--primary bz-btn--sm" onClick={() => setModal('new')}>
          <PlusIcon size={14} /> Add product
        </button>
      }
    >
      {loading ? (
        <div className="bz-empty"><div className="bz-spinner bz-spinner--lg" /></div>
      ) : products.length === 0 ? (
        <div className="bz-card">
          <div className="bz-empty">
            <div className="bz-empty-icon"><PackageIcon size={24} /></div>
            <div className="bz-empty-title">No products yet</div>
            <div className="bz-empty-desc">Add your products and services. The AI uses these to answer customer price questions.</div>
            <button className="bz-btn bz-btn--primary bz-btn--sm" onClick={() => setModal('new')} style={{ marginTop: 8 }}>
              <PlusIcon size={14} /> Add first product
            </button>
          </div>
        </div>
      ) : (
        <div className="bz-card bz-card--flush">
          <div className="bz-table-wrap">
            <table className="bz-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th style={{ width: 80 }}></th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{p.name}</div>
                      {p.description && (
                        <div className="bz-text-xs bz-text-muted" style={{ marginTop: 2, maxWidth: 320 }} title={p.description}>
                          {p.description.length > 60 ? p.description.slice(0, 60) + '…' : p.description}
                        </div>
                      )}
                    </td>
                    <td>{p.category ? <span className="bz-badge bz-badge--muted">{p.category}</span> : <span className="bz-text-muted">—</span>}</td>
                    <td style={{ fontWeight: 600 }}>
                      {p.price ? `${Number(p.price).toLocaleString()} ${p.currency || 'ETB'}` : '—'}
                    </td>
                    <td>
                      <span className={`bz-badge bz-badge--${p.is_available ? 'success' : 'muted'}`}>
                        {p.is_available ? 'Available' : 'Unavailable'}
                      </span>
                    </td>
                    <td>
                      <div className="bz-row" style={{ gap: 4 }}>
                        <button className="bz-btn bz-btn--ghost bz-btn--icon-sm" onClick={() => setModal(p)} title="Edit">
                          <EditIcon size={14} />
                        </button>
                        <button
                          className="bz-btn bz-btn--ghost bz-btn--icon-sm"
                          onClick={() => handleDelete(p.id)}
                          disabled={deleting === p.id}
                          style={{ color: 'var(--danger)' }}
                          title="Delete"
                        >
                          {deleting === p.id ? <span className="bz-spinner" /> : <TrashIcon size={14} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal && (
        <ProductModal
          product={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={onSaved}
        />
      )}
    </Layout>
  );
}
