'use client';

import { useEffect, useRef, useState } from 'react';
import Layout from '@/components/layout/Layout';
import { Field, ListState } from '@/components/ui/parts';
import api from '@/lib/api';
import useLoad from '@/lib/useLoad';
import useQuery from '@/lib/useQuery';
import useUsername from '@/lib/useUsername';
import AccountTab from './AccountTab';
import DeliveryAreas from './DeliveryAreas';
import LookTab from './LookTab';
import PlanTab from './PlanTab';
import TeamTab from './TeamTab';
import { useAuth } from '@/contexts/AuthContext';
import {
  BriefcaseIcon, ClockIcon, EditIcon, EyeIcon, HelpIcon, PayoutsIcon, PlusIcon, SettingsIcon, TrashIcon, UsersIcon,
} from '@/components/icons/Icons';

const DRAFT_CHANNELS = [
  ['telegram_business', 'My own Telegram account'],
  ['telegram', 'Telegram bot'],
  ['whatsapp', 'WhatsApp'],
  ['web_widget', 'Shop page'],
];

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const DAY_LABEL = { monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday' };

/** Saved by its own button, since it changes the address customers use. */
function Username() {
  const { current, value, change, save, busy, error } = useUsername();
  const changed = value !== current;
  return (
    <div className="bz-stack" style={{ gap: 8 }}>
      <div className="bz-row" style={{ gap: 10, alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 0 }}><Field label="Username">
          <input
            className="bz-input" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={30}
            value={value} onChange={e => change(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (changed && !busy) save(); } }}
          />
        </Field></div>
        {changed && <button type="button" className="bz-btn bz-btn--secondary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Change'}</button>}
      </div>
      <div className="bz-text-sm bz-text-secondary" style={{ overflowWrap: 'anywhere' }}>Your shop page: {window.location.origin}/shop/{value || current}. Links you already shared keep working.</div>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
    </div>
  );
}

function BusinessTab({ business, refreshBusiness }) {
  const [form, setForm] = useState({
    name: business?.name || '',
    business_type: business?.business_type || '',
    description: business?.description || '',
    location: business?.location || '',
    phone: business?.phone || '',
    email: business?.email || '',
    website: business?.website || '',
    delivery_info: business?.delivery_info || '',
    delivery_areas: business?.delivery_areas || [],
    payment_info: business?.payment_info || '',
    return_info: business?.return_info || '',
    takes_orders: business?.takes_orders !== false,
    ai_enabled: business?.ai_enabled !== false,
    weekly_report: business?.weekly_report !== false,
    ai_tone: business?.ai_tone || 'professional',
    ai_language_preference: business?.ai_language_preference || 'auto',
    ai_can_capture_leads: business?.ai_can_capture_leads !== false,
    ai_can_create_appointments: business?.ai_can_create_appointments !== false,
    ai_draft_channels: business?.ai_draft_channels || ['telegram_business'],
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
      <div className="bz-settings-section">
        <div>
          <h2 className="bz-settings-section-title">Business info</h2>
          <p className="bz-settings-section-desc">The AI uses this to answer customer questions.</p>
        </div>
        <div className="bz-card bz-stack">
          <Field label="Business name">
            <input className="bz-input" required value={form.name} onChange={e => h('name', e.target.value)} />
          </Field>
          <Username />
          <div className="bz-grid-2">
            <Field label="Business type">
              <input className="bz-input" value={form.business_type} onChange={e => h('business_type', e.target.value)} />
            </Field>
            <Field label="Phone">
              <input className="bz-input" value={form.phone} onChange={e => h('phone', e.target.value)} />
            </Field>
          </div>
          <Field label="Location">
            <input className="bz-input" value={form.location} onChange={e => h('location', e.target.value)} />
          </Field>
          <div className="bz-grid-2">
            <Field label="Email">
              <input className="bz-input" type="email" value={form.email} onChange={e => h('email', e.target.value)} />
            </Field>
            <Field label="Website">
              <input className="bz-input" value={form.website} onChange={e => h('website', e.target.value)} />
            </Field>
          </div>
          <Field label="Description">
            <textarea className="bz-textarea" rows={3} value={form.description} onChange={e => h('description', e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="bz-settings-section">
        <div>
          <h2 className="bz-settings-section-title">Orders, delivery and payment</h2>
          <p className="bz-settings-section-desc">Customers ask about these first, and the AI answers them in your words.</p>
        </div>
        <div className="bz-card bz-stack">
          <Field label="Delivery">
            <textarea className="bz-textarea" rows={3} maxLength={1000} value={form.delivery_info} onChange={e => h('delivery_info', e.target.value)} placeholder="e.g. We deliver in Addis Ababa for 150 Birr, usually the same day. You can also pick it up in Bole." />
          </Field>
          <DeliveryAreas areas={form.delivery_areas} currency={business?.currency || 'ETB'} onChange={(areas) => h('delivery_areas', areas)} />
          <Field label="How customers pay">
            <textarea className="bz-textarea" rows={3} maxLength={1000} value={form.payment_info} onChange={e => h('payment_info', e.target.value)} placeholder="e.g. Telebirr 0911 22 33 44 (Abeba Kebede), or cash on delivery." />
          </Field>
          <Field label="Returns and refunds">
            <textarea className="bz-textarea" rows={3} maxLength={1000} value={form.return_info} onChange={e => h('return_info', e.target.value)} placeholder="e.g. You can return it within 7 days if it was not used. We pay you back by Telebirr." />
          </Field>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.takes_orders} onChange={e => h('takes_orders', e.target.checked)} />
            <div>
              <div style={{ fontWeight: 500 }}>Take orders</div>
              <div className="bz-text-sm bz-text-secondary">Customers order in the chat or in your shop window. Nothing is final until you confirm it.</div>
            </div>
          </label>
        </div>
      </div>

      <div className="bz-settings-section">
        <div>
          <h2 className="bz-settings-section-title">AI behavior</h2>
          <p className="bz-settings-section-desc">How the AI talks to your customers, and what it may do.</p>
        </div>
        <div className="bz-card bz-stack">
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.ai_enabled} onChange={e => h('ai_enabled', e.target.checked)} />
            <div>
              <div style={{ fontWeight: 500 }}>The AI answers my customers</div>
              <div className="bz-text-sm bz-text-secondary">When this is off, you answer everybody yourself</div>
            </div>
          </label>
          <div className="bz-grid-2">
            <Field label="AI tone">
              <select className="bz-select" value={form.ai_tone} onChange={e => h('ai_tone', e.target.value)}>
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
              </select>
            </Field>
            <Field label="Language preference">
              <select className="bz-select" value={form.ai_language_preference} onChange={e => h('ai_language_preference', e.target.value)}>
                <option value="auto">Auto-detect</option>
                <option value="en">English only</option>
                <option value="am">Amharic only</option>
              </select>
            </Field>
          </div>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.ai_can_capture_leads} onChange={e => h('ai_can_capture_leads', e.target.checked)} />
            <div>
              <div style={{ fontWeight: 500 }}>AI can capture leads</div>
              <div className="bz-text-sm bz-text-secondary">AI will ask customers for name & phone and save them as leads</div>
            </div>
          </label>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.ai_can_create_appointments} onChange={e => h('ai_can_create_appointments', e.target.checked)} />
            <div>
              <div style={{ fontWeight: 500 }}>Customers can ask for an appointment</div>
              <div className="bz-text-sm bz-text-secondary">Shows a booking form on your shop page</div>
            </div>
          </label>
          <fieldset className="bz-fieldset">
            <legend>Ask me before sending</legend>
            <p className="bz-text-sm bz-text-secondary">The AI writes a draft, and you send, change or skip it under Conversations. Everywhere else it answers by itself.</p>
            {DRAFT_CHANNELS.map(([id, label]) => (
              <label key={id} className="bz-checkbox-row">
                <input
                  type="checkbox" checked={form.ai_draft_channels.includes(id)}
                  onChange={e => h('ai_draft_channels', e.target.checked ? [...form.ai_draft_channels, id] : form.ai_draft_channels.filter(c => c !== id))}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={form.weekly_report} onChange={e => h('weekly_report', e.target.checked)} />
            <div>
              <div style={{ fontWeight: 500 }}>Weekly report</div>
              <div className="bz-text-sm bz-text-secondary">Your chats and sales in Telegram, every Monday</div>
            </div>
          </label>
        </div>
      </div>

      {error && <div className="bz-error-box" role="alert">{error}</div>}
      {saved && <div className="bz-success-box" role="status">Saved</div>}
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
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.put('/business', { opening_hours: hours });
      await refreshBusiness();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err.response?.data?.error || 'The hours could not be saved. Please try again.');
    }
    setSaving(false);
  };

  const setDay = (day, change) => setHours(hs => ({ ...hs, [day]: { ...hs[day], ...change } }));

  return (
    <form className="bz-settings-section" onSubmit={save}>
      <div>
        <h2 className="bz-settings-section-title">Opening hours</h2>
        <p className="bz-settings-section-desc">Customers who ask when you are open get these times.</p>
      </div>
      <div className="bz-card">
        {!business?.opening_hours && <p className="bz-text-secondary" style={{ marginBottom: 12 }}>You have not saved any hours yet. These are only a start, and customers do not see them.</p>}
        {DAYS.map(day => {
          const h = hours[day];
          return (
            <div key={day} className="bz-hours-row">
              <span className={`bz-hours-day ${!h.closed ? 'active' : ''}`}>{DAY_LABEL[day]}</span>
              <input className="bz-input" type="time" aria-label={`${DAY_LABEL[day]} opens`} value={h.open} onChange={e => setDay(day, { open: e.target.value })} disabled={h.closed} />
              <input className="bz-input" type="time" aria-label={`${DAY_LABEL[day]} closes`} value={h.close} onChange={e => setDay(day, { close: e.target.value })} disabled={h.closed} />
              <label className="bz-checkbox-row">
                <input type="checkbox" checked={!!h.closed} onChange={e => setDay(day, { closed: e.target.checked })} />
                <span className="bz-text-sm bz-text-secondary">Closed</span>
              </label>
            </div>
          );
        })}
        {saved && <div className="bz-success-box" role="status" style={{ marginTop: 12 }}>Hours saved</div>}
        {error && <div className="bz-error-box" role="alert" style={{ marginTop: 12 }}>{error}</div>}
        <div className="bz-row--end" style={{ marginTop: 16 }}>
          <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>
            {saving ? <span className="bz-spinner" /> : null}
            {saving ? 'Saving…' : 'Save hours'}
          </button>
        </div>
      </div>
    </form>
  );
}

/** One question with its answer. "Edit" turns it into a form. */
function Faq({ faq, onSaved, onDelete }) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    if (!form.question.trim() || !form.answer.trim()) { setError('Please write a question and an answer.'); return; }
    setSaving(true);
    setError('');
    try {
      const { data } = await api.put(`/faqs/${faq.id}`, form);
      onSaved(data.data);
      setForm(null);
    } catch (err) {
      setError(err.response?.data?.error || 'The question could not be saved. Please try again.');
    }
    setSaving(false);
  };
  if (!form) {
    return (
      <div className="bz-card">
        <div className="bz-row--between" style={{ marginBottom: 4 }}>
          <div style={{ fontWeight: 600, flex: 1 }}>{faq.question}</div>
          <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label={`Edit: ${faq.question}`} title="Edit" onClick={() => setForm({ question: faq.question, answer: faq.answer })}><EditIcon size={15} /></button>
          <button type="button" className="bz-btn bz-btn--ghost bz-btn--delete bz-btn--icon-sm" aria-label={`Delete: ${faq.question}`} title="Delete" onClick={onDelete}><TrashIcon size={15} /></button>
        </div>
        <div className="bz-text-secondary">{faq.answer}</div>
      </div>
    );
  }
  return (
    <form className="bz-card bz-stack" onSubmit={save}>
      <Field label="Question"><input className="bz-input" value={form.question} onChange={e => setForm(f => ({ ...f, question: e.target.value }))} autoFocus /></Field>
      <Field label="Answer"><textarea className="bz-textarea" rows={3} value={form.answer} onChange={e => setForm(f => ({ ...f, answer: e.target.value }))} /></Field>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <div className="bz-row--end">
        <button type="button" className="bz-btn bz-btn--ghost" onClick={() => { setForm(null); setError(''); }}>Cancel</button>
        <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

function FAQsTab() {
  const { data: faqs, loading, reload, setData: setFaqs } = useLoad('/faqs');
  const [adding, setAdding] = useState(false);
  const [newFaq, setNewFaq] = useState({ question: '', answer: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');

  const addFaq = async (e) => {
    e.preventDefault();
    if (!newFaq.question.trim() || !newFaq.answer.trim()) { setError('Please write a question and an answer.'); return; }
    setSaving(true);
    setError('');
    try {
      const { data } = await api.post('/faqs', newFaq);
      if (data.success) {
        setFaqs(fs => [...fs, data.data]);
        setNewFaq({ question: '', answer: '' });
        setAdding(false);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'The question could not be saved. Please try again.');
    }
    setSaving(false);
  };

  const deleteFaq = async (id) => {
    if (!window.confirm('Delete this FAQ?')) return;
    setDeleteError('');
    try {
      await api.delete(`/faqs/${id}`);
      setFaqs(fs => fs.filter(f => f.id !== id));
    } catch {
      setDeleteError('The question could not be deleted. Please try again.');
    }
  };

  if (!faqs) return <ListState loading={loading} onRetry={reload} />;

  return (
    <div className="bz-settings-section">
      <div>
        <h2 className="bz-settings-section-title">Questions customers ask</h2>
        <p className="bz-settings-section-desc">The AI answers these in your words.</p>
      </div>
      <div className="bz-stack">
      {faqs.map(faq => (
        <Faq key={faq.id} faq={faq} onSaved={(saved) => setFaqs(fs => fs.map(f => (f.id === saved.id ? saved : f)))} onDelete={() => deleteFaq(faq.id)} />
      ))}

      {deleteError && <div className="bz-error-box" role="alert">{deleteError}</div>}

      {adding ? (
        <div className="bz-card">
          <form className="bz-stack" onSubmit={addFaq}>
            <Field label="Question">
              <input className="bz-input" value={newFaq.question} onChange={e => setNewFaq(f => ({ ...f, question: e.target.value }))} placeholder="e.g. What payment methods do you accept?" autoFocus />
            </Field>
            <Field label="Answer">
              <textarea className="bz-textarea" rows={3} value={newFaq.answer} onChange={e => setNewFaq(f => ({ ...f, answer: e.target.value }))} placeholder="We accept Telebirr, CBE Birr, and cash." />
            </Field>
            {error && <div className="bz-error-box" role="alert">{error}</div>}
            <div className="bz-row--end">
              <button type="button" className="bz-btn bz-btn--ghost" onClick={() => { setAdding(false); setError(''); }}>Cancel</button>
              <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>
                {saving ? <span className="bz-spinner" /> : null}
                {saving ? 'Adding…' : 'Add question'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <button type="button" className="bz-btn bz-btn--secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}>
          <PlusIcon size={14} /> Add a question
        </button>
      )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const { user, business, refreshBusiness } = useAuth();
  const [params, change] = useQuery();
  const isHelper = user?.role === 'helper';
  const setTab = (id) => change({ tab: id === TABS[0].id ? null : id, problem: null }, { replace: true });

  const TABS = [
    ...(isHelper ? [] : [
      { id: 'business', label: 'Business profile', icon: BriefcaseIcon },
      { id: 'hours', label: 'Opening hours', icon: ClockIcon },
      { id: 'design', label: 'Shop window', icon: EyeIcon },
    ]),
    { id: 'faqs', label: 'FAQs', icon: HelpIcon },
    ...(business?.plan?.has_billing && !isHelper ? [{ id: 'plan', label: 'Plan', icon: PayoutsIcon }] : []),
    { id: 'team', label: 'Team', icon: UsersIcon },
    { id: 'account', label: 'Account', icon: SettingsIcon },
  ];
  const tab = TABS.find((t) => t.id === params.get('tab'))?.id || TABS[0].id;
  const tabs = useRef(null);
  // On a phone the list is a row, wider than the screen
  useEffect(() => { tabs.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [tab]);

  return (
    <Layout title="Settings">
      <div className="bz-settings">
      <nav className="bz-settings-nav" aria-label="Settings" ref={tabs}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" className={`bz-settings-link ${tab === id ? 'active' : ''}`} aria-pressed={tab === id} onClick={() => setTab(id)}>
            <Icon size={17} />{label}
          </button>
        ))}
      </nav>

      <div className="bz-settings-body">
      {tab === 'business' && <BusinessTab business={business} refreshBusiness={refreshBusiness} />}
      {tab === 'hours' && <HoursTab business={business} refreshBusiness={refreshBusiness} />}
      {tab === 'design' && <LookTab business={business} refreshBusiness={refreshBusiness} />}
      {tab === 'faqs' && <FAQsTab />}
      {tab === 'plan' && <PlanTab />}
      {tab === 'team' && <TeamTab isHelper={isHelper} />}
      {tab === 'account' && <AccountTab problem={params.get('problem')} />}
      </div>
      </div>
    </Layout>
  );
}
