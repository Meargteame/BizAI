import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../lib/api';
import { CheckIcon } from '../components/icons/Icons';

const BUSINESS_TYPES = [
  'Café / Coffee Shop', 'Restaurant', 'Retail Shop', 'Beauty Salon / Spa',
  'Healthcare / Clinic', 'Education / Tutoring', 'Fashion / Clothing',
  'Electronics', 'Real Estate', 'Photography', 'Bakery / Pastry', 'Other',
];

const DEFAULT_HOURS = {
  monday:    { open: '08:00', close: '18:00', closed: false },
  tuesday:   { open: '08:00', close: '18:00', closed: false },
  wednesday: { open: '08:00', close: '18:00', closed: false },
  thursday:  { open: '08:00', close: '18:00', closed: false },
  friday:    { open: '08:00', close: '18:00', closed: false },
  saturday:  { open: '09:00', close: '15:00', closed: false },
  sunday:    { open: '09:00', close: '15:00', closed: true  },
};

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_LABEL = { monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' };

const STEPS = [
  { num: 1, label: 'Business Details' },
  { num: 2, label: 'Hours' },
  { num: 3, label: 'First Product' },
];

export default function OnboardingPage() {
  const { business, refreshBusiness } = useAuth();
  const navigate = useNavigate();
  // The business as it was when the page opened. An owner who already created
  // one resumes at step 2, since creating a second is refused.
  const [existing] = useState(business);
  const [step, setStep] = useState(existing ? 2 : 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [biz, setBiz] = useState({
    name: '', business_type: '', description: '', location: '', phone: '', email: '', website: '',
  });
  const [hours, setHours] = useState(existing?.opening_hours || DEFAULT_HOURS);
  const [product, setProduct] = useState({ name: '', price: '', description: '', category: '' });
  const [skipProduct, setSkipProduct] = useState(false);

  const setBizField = (k, v) => setBiz(b => ({ ...b, [k]: v }));
  const setHourField = (day, field, value) => setHours(h => ({ ...h, [day]: { ...h[day], [field]: value } }));

  const getStepClass = (s) => {
    if (s < step) return 'done';
    if (s === step) return 'active';
    return 'pending';
  };

  const handleStep1 = async (e) => {
    e.preventDefault();
    setError('');
    if (!biz.name.trim()) { setError('Business name is required'); return; }
    setLoading(true);
    try {
      await api.post('/business', { ...biz, opening_hours: hours, currency: 'ETB' });
      await refreshBusiness();
      setStep(2);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create business');
    } finally {
      setLoading(false);
    }
  };

  const handleStep2 = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.put('/business', { opening_hours: hours });
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save hours');
    } finally {
      setLoading(false);
    }
  };

  const handleStep3 = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (!skipProduct && product.name.trim()) {
        await api.post('/products', {
          name: product.name,
          price: parseFloat(product.price) || 0,
          currency: 'ETB',
          description: product.description,
          category: product.category,
        });
      }
      await api.put('/business', { onboarding_completed: true });
      await refreshBusiness();
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  if (existing?.onboarding_completed) return <Navigate to="/dashboard" replace />;

  return (
    <div className="bz-onboarding-page">
      <div className="bz-onboarding-wrap">
        {/* Header */}
        <div className="bz-onboarding-header">
          <div className="bz-onboarding-logo">
            <div className="bz-auth-logo-mark">B</div>
            <span className="bz-auth-logo-name">BizAI</span>
          </div>
          <h1 className="bz-onboarding-title">Set up your business</h1>
          <p className="bz-onboarding-subtitle">Takes about 3 minutes. You can always edit this later.</p>
        </div>

        {/* Step indicators */}
        <div className="bz-wizard-steps">
          {STEPS.map((s, i) => (
            <React.Fragment key={s.num}>
              <div className={`bz-wizard-step ${getStepClass(s.num)}`}>
                <div className="bz-wizard-step-info">
                  <div className="bz-wizard-step-num">
                    {step > s.num ? <CheckIcon size={12} /> : s.num}
                  </div>
                  <span className="bz-wizard-step-label">{s.label}</span>
                </div>
              </div>
              {i < STEPS.length - 1 && (
                <div className={`bz-wizard-connector ${step > s.num ? 'done' : ''}`} />
              )}
            </React.Fragment>
          ))}
        </div>

        {error && <div className="bz-error-box" style={{ marginBottom: 20 }}>⚠ {error}</div>}

        {/* Step 1 — Business Details */}
        {step === 1 && (
          <div className="bz-card bz-card--padded">
            <div className="bz-card-header">
              <div>
                <div className="bz-card-title">Business Details</div>
                <div className="bz-card-subtitle">Tell us about your business</div>
              </div>
            </div>
            <form className="bz-stack" onSubmit={handleStep1}>
              <div className="bz-form-group">
                <label className="bz-label">Business name <span className="bz-required">*</span></label>
                <input className="bz-input" value={biz.name} onChange={e => setBizField('name', e.target.value)} placeholder="e.g. Addis Coffee & Roastery" autoFocus />
              </div>

              <div className="bz-grid-2">
                <div className="bz-form-group">
                  <label className="bz-label">Business type</label>
                  <select className="bz-select" value={biz.business_type} onChange={e => setBizField('business_type', e.target.value)}>
                    <option value="">Select type…</option>
                    {BUSINESS_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div className="bz-form-group">
                  <label className="bz-label">Phone number</label>
                  <input className="bz-input" value={biz.phone} onChange={e => setBizField('phone', e.target.value)} placeholder="+251 9XX XXX XXX" />
                </div>
              </div>

              <div className="bz-form-group">
                <label className="bz-label">Location / Address</label>
                <input className="bz-input" value={biz.location} onChange={e => setBizField('location', e.target.value)} placeholder="e.g. Bole, Addis Ababa" />
              </div>

              <div className="bz-grid-2">
                <div className="bz-form-group">
                  <label className="bz-label">Business email</label>
                  <input className="bz-input" type="email" value={biz.email} onChange={e => setBizField('email', e.target.value)} placeholder="info@yourbusiness.com" />
                </div>
                <div className="bz-form-group">
                  <label className="bz-label">Website (optional)</label>
                  <input className="bz-input" value={biz.website} onChange={e => setBizField('website', e.target.value)} placeholder="https://yourbusiness.com" />
                </div>
              </div>

              <div className="bz-form-group">
                <label className="bz-label">Short description</label>
                <textarea className="bz-textarea" rows={3} value={biz.description} onChange={e => setBizField('description', e.target.value)} placeholder="What does your business do? This helps the AI answer customer questions." />
              </div>

              <div className="bz-row--end" style={{ marginTop: 8 }}>
                <button type="submit" className="bz-btn bz-btn--primary bz-btn--lg" disabled={loading}>
                  {loading ? <span className="bz-spinner" /> : null}
                  {loading ? 'Creating…' : 'Next: Set hours →'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Step 2 — Opening Hours */}
        {step === 2 && (
          <div className="bz-card bz-card--padded">
            <div className="bz-card-header">
              <div>
                <div className="bz-card-title">Opening Hours</div>
                <div className="bz-card-subtitle">When is your business open?</div>
              </div>
            </div>
            <form onSubmit={handleStep2}>
              <div style={{ marginBottom: 20 }}>
                {DAYS.map(day => {
                  const h = hours[day];
                  return (
                    <div key={day} className="bz-hours-row">
                      <span className={`bz-hours-day ${!h.closed ? 'active' : ''}`}>{DAY_LABEL[day]}</span>
                      <input
                        className="bz-input"
                        type="time"
                        value={h.open}
                        onChange={e => setHourField(day, 'open', e.target.value)}
                        disabled={h.closed}
                        style={{ opacity: h.closed ? 0.4 : 1 }}
                      />
                      <input
                        className="bz-input"
                        type="time"
                        value={h.close}
                        onChange={e => setHourField(day, 'close', e.target.value)}
                        disabled={h.closed}
                        style={{ opacity: h.closed ? 0.4 : 1 }}
                      />
                      <label className="bz-checkbox-row" style={{ justifyContent: 'center' }}>
                        <input type="checkbox" checked={h.closed} onChange={e => setHourField(day, 'closed', e.target.checked)} />
                        <span className="bz-text-xs bz-text-muted">Off</span>
                      </label>
                    </div>
                  );
                })}
              </div>
              <div className="bz-row--end" style={{ marginTop: 8 }}>
                <button type="button" className="bz-btn bz-btn--ghost" onClick={() => setStep(3)}>Skip</button>
                <button type="submit" className="bz-btn bz-btn--primary bz-btn--lg" disabled={loading}>
                  {loading ? <span className="bz-spinner" /> : null}
                  {loading ? 'Saving…' : 'Next: Add a product →'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Step 3 — First Product */}
        {step === 3 && (
          <div className="bz-card bz-card--padded">
            <div className="bz-card-header">
              <div>
                <div className="bz-card-title">Add your first product or service</div>
                <div className="bz-card-subtitle">The AI uses this to answer customer price questions</div>
              </div>
            </div>
            <form className="bz-stack" onSubmit={handleStep3}>
              {!skipProduct ? (
                <>
                  <div className="bz-grid-2">
                    <div className="bz-form-group">
                      <label className="bz-label">Product / Service name</label>
                      <input className="bz-input" value={product.name} onChange={e => setProduct(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Latte Coffee" autoFocus />
                    </div>
                    <div className="bz-form-group">
                      <label className="bz-label">Price (ETB)</label>
                      <input className="bz-input" type="number" min="0" step="0.01" value={product.price} onChange={e => setProduct(p => ({ ...p, price: e.target.value }))} placeholder="0.00" />
                    </div>
                  </div>
                  <div className="bz-form-group">
                    <label className="bz-label">Category</label>
                    <input className="bz-input" value={product.category} onChange={e => setProduct(p => ({ ...p, category: e.target.value }))} placeholder="e.g. Beverages" />
                  </div>
                  <div className="bz-form-group">
                    <label className="bz-label">Description (optional)</label>
                    <textarea className="bz-textarea" rows={2} value={product.description} onChange={e => setProduct(p => ({ ...p, description: e.target.value }))} placeholder="What is it? Who is it for?" />
                  </div>
                </>
              ) : (
                <div className="bz-empty" style={{ padding: '24px 0' }}>
                  <p className="bz-text-secondary">You can add products anytime from the Products page.</p>
                </div>
              )}

              <div className="bz-row--between" style={{ marginTop: 8 }}>
                <button type="button" className="bz-btn bz-btn--ghost" onClick={() => setSkipProduct(s => !s)}>
                  {skipProduct ? '← Add a product' : 'Skip for now'}
                </button>
                <button type="submit" className="bz-btn bz-btn--primary bz-btn--lg" disabled={loading}>
                  {loading ? <span className="bz-spinner" /> : null}
                  {loading ? 'Setting up…' : 'Go to dashboard →'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
