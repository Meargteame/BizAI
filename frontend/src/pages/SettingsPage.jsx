import React, { useState, useEffect } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { PlusIcon, TrashIcon, EditIcon } from '../components/icons/Icons';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_LABEL = { monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday' };

function BusinessTab({ business, refreshBusiness }) {
  const [form, setForm] = useState({
    name: business?.name || '',
    business_type: business?.business_type || '',
    description: business?.description || '',
    location: business?.location || '',
    phone: business?.phone || '',
    email: business?.email || '',
    website: business?.website || '',
    ai_tone: business?.ai_tone || 'professional',
    ai_language_preference: business?.ai_language_preference || 'auto',
    ai_can_capture_leads: business?.ai_can_capture_leads !== false,
    ai_can_create_appointments: business?.ai_can_create_appointments !== false,
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      await api.put('/business', form);
      await refreshBusiness();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const h = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <form className="bz-stack" onSubmit={save}>
      {error && <div className="bz-error-box">⚠ {error}</div>}
      {saved && <div className="bz-success-box">✓ Saved successfully</div>}

      <div className="bz-settings-section">
        <div className="bz-settings-section-title">Business Info</div>
        <div className="bz-settings-section-desc">This information is used by the AI to answer customer questions.</div>
        <div className="bz-stack" style={{ gap: 14 }}>
          <div className="bz-form-group">
            <label className="bz-label">Business name</label>
            <input className="bz-input" value={form.name} onChange={e => h('name', e.target.value)} />
          </div>
          <div className="bz-grid-2">
            <div className="bz-form-group">
              <label className="bz-label">Business type</label>
              <input className="bz-input" value={form.business_type} onChange={e => h('business_type', e.target.value)} />
            </div>
            <div className="bz-form-group">
              <label className="bz-label">Phone</label>
              <input className="bz-input" value={form.phone} onChange={e => h('phone', e.target.value)} />
            </div>
          </div>
          <div className="bz-form-group">
            <label className="bz-label">Location</label>
            <input className="bz-input" value={form.location} onChange={e => h('location', e.target.value)} />
          </div>
          <div className="bz-grid-2">
            <div className="bz-form-group">
              <label className="bz-label">Email</label>
              <input className="bz-input" type="email" value={form.email} onChange={e => h('email', e.target.value)} />
            </div>
            <div className="bz-form-group">
              <label className="bz-label">Website</label>
              <input className="bz-input" value={form.website} onChange={e => h('website', e.target.value)} />
            </div>
          </div>
          <div className="bz-form-group">
            <label className="bz-label">Description</label>
            <textarea className="bz-textarea" rows={3} value={form.description} onChange={e => h('description', e.target.value)} />
          </div>
        </div>
      </div>

      <div className="bz-settings-section">
        <div className="bz-settings-section-title">AI Behavior</div>
        <div className="bz-settings-section-desc">Control how the AI assistant interacts with your customers.</div>
        <div className="bz-stack" style={{ gap: 14 }}>
          <div className="bz-grid-2">
            <div className="bz-form-group">
              <label className="bz-label">AI tone</label>
              <select className="bz-select" value={form.ai_tone} onChange={e => h('ai_tone', e.target.value)}>
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
              </select>
            </div>
            <div className="bz-form-group">
              <label className="bz-label">Language preference</label>
              <select className="bz-select" value={form.ai_language_preference} onChange={e => h('ai_language_preference', e.target.value)}>
                <option value="auto">Auto-detect</option>
                <option value="en">English only</option>
                <option value="am">Amharic only</option>
              </select>
            </div>
          </div>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.ai_can_capture_leads} onChange={e => h('ai_can_capture_leads', e.target.checked)} />
            <div>
              <div className="bz-fw-500 bz-text-sm">AI can capture leads</div>
              <div className="bz-text-xs bz-text-muted">AI will ask customers for name & phone and save them as leads</div>
            </div>
          </label>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.ai_can_create_appointments} onChange={e => h('ai_can_create_appointments', e.target.checked)} />
            <div>
              <div className="bz-fw-500 bz-text-sm">AI can book appointments</div>
              <div className="bz-text-xs bz-text-muted">AI will offer appointment booking to customers automatically</div>
            </div>
          </label>
        </div>
      </div>

      <div className="bz-row--end">
        <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>
          {saving ? <span className="bz-spinner" /> : null}
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}

function HoursTab({ business, refreshBusiness }) {
  const DEFAULT = { open: '08:00', close: '18:00', closed: false };
  const [hours, setHours] = useState(() => {
    const h = business?.opening_hours || {};
    return DAYS.reduce((acc, d) => ({ ...acc, [d]: h[d] || DEFAULT }), {});
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/business', { opening_hours: hours });
      await refreshBusiness();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {}
    setSaving(false);
  };

  return (
    <form onSubmit={save}>
      {saved && <div className="bz-success-box" style={{ marginBottom: 16 }}>✓ Hours saved</div>}
      {DAYS.map(day => {
        const h = hours[day] || DEFAULT;
        return (
          <div key={day} className="bz-hours-row">
            <span className={`bz-hours-day ${!h.closed ? 'active' : ''}`}>{DAY_LABEL[day]}</span>
            <input className="bz-input" type="time" value={h.open} onChange={e => setHours(hs => ({ ...hs, [day]: { ...h, open: e.target.value } }))} disabled={h.closed} style={{ opacity: h.closed ? 0.4 : 1 }} />
            <input className="bz-input" type="time" value={h.close} onChange={e => setHours(hs => ({ ...hs, [day]: { ...h, close: e.target.value } }))} disabled={h.closed} style={{ opacity: h.closed ? 0.4 : 1 }} />
            <label className="bz-checkbox-row" style={{ justifyContent: 'center' }}>
              <input type="checkbox" checked={h.closed} onChange={e => setHours(hs => ({ ...hs, [day]: { ...h, closed: e.target.checked } }))} />
              <span className="bz-text-xs bz-text-muted">Closed</span>
            </label>
          </div>
        );
      })}
      <div className="bz-row--end" style={{ marginTop: 20 }}>
        <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>
          {saving ? <span className="bz-spinner" /> : null}
          {saving ? 'Saving…' : 'Save hours'}
        </button>
      </div>
    </form>
  );
}

function FAQsTab() {
  const [faqs, setFaqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [newFaq, setNewFaq] = useState({ question: '', answer: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/faqs');
        if (data.success) setFaqs(data.data?.faqs || data.data || []);
      } catch {}
      setLoading(false);
    };
    load();
  }, []);

  const addFaq = async (e) => {
    e.preventDefault();
    if (!newFaq.question.trim() || !newFaq.answer.trim()) return;
    setSaving(true);
    try {
      const { data } = await api.post('/faqs', newFaq);
      if (data.success) {
        setFaqs(fs => [...fs, data.data]);
        setNewFaq({ question: '', answer: '' });
        setAdding(false);
      }
    } catch {}
    setSaving(false);
  };

  const deleteFaq = async (id) => {
    if (!window.confirm('Delete this FAQ?')) return;
    try {
      await api.delete(`/faqs/${id}`);
      setFaqs(fs => fs.filter(f => f.id !== id));
    } catch {}
  };

  if (loading) return <div className="bz-empty"><div className="bz-spinner" /></div>;

  return (
    <div>
      {faqs.map(faq => (
        <div key={faq.id} className="bz-card" style={{ marginBottom: 10 }}>
          <div className="bz-row--between" style={{ marginBottom: 8 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{faq.question}</div>
            <button className="bz-btn bz-btn--ghost bz-btn--icon-sm" style={{ color: 'var(--danger)' }} onClick={() => deleteFaq(faq.id)}>
              <TrashIcon size={14} />
            </button>
          </div>
          <div className="bz-text-secondary bz-text-sm">{faq.answer}</div>
        </div>
      ))}

      {adding ? (
        <div className="bz-card">
          <form className="bz-stack" onSubmit={addFaq}>
            <div className="bz-form-group">
              <label className="bz-label">Question</label>
              <input className="bz-input" value={newFaq.question} onChange={e => setNewFaq(f => ({ ...f, question: e.target.value }))} placeholder="e.g. What payment methods do you accept?" autoFocus />
            </div>
            <div className="bz-form-group">
              <label className="bz-label">Answer</label>
              <textarea className="bz-textarea" rows={3} value={newFaq.answer} onChange={e => setNewFaq(f => ({ ...f, answer: e.target.value }))} placeholder="We accept Telebirr, CBE Birr, and cash." />
            </div>
            <div className="bz-row--end">
              <button type="button" className="bz-btn bz-btn--ghost" onClick={() => setAdding(false)}>Cancel</button>
              <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>
                {saving ? <span className="bz-spinner" /> : null}
                {saving ? 'Adding…' : 'Add FAQ'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <button className="bz-btn bz-btn--secondary" onClick={() => setAdding(true)}>
          <PlusIcon size={14} /> Add FAQ
        </button>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const { business, refreshBusiness } = useAuth();
  const [tab, setTab] = useState('business');

  const TABS = [
    { id: 'business', label: 'Business Profile' },
    { id: 'hours', label: 'Opening Hours' },
    { id: 'faqs', label: 'FAQs' },
  ];

  return (
    <Layout title="Settings">
      <div className="bz-tabs">
        {TABS.map(t => (
          <button key={t.id} className={`bz-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'business' && <BusinessTab business={business} refreshBusiness={refreshBusiness} />}
      {tab === 'hours' && <HoursTab business={business} refreshBusiness={refreshBusiness} />}
      {tab === 'faqs' && <FAQsTab />}
    </Layout>
  );
}
