import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import api from '../lib/api';
import LightFountain from '../components/LightFountain';
import { AuthField, AuthSubmit } from '../components/AuthLayout';
import { ArrowLeftIcon, CheckIcon, ClockIcon, CopyIcon, MapPinIcon, SendIcon } from '../components/icons/Icons';
import '../styles/landing.css';
import '../styles/auth.css';
import '../styles/onboarding.css';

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
const DAYS = Object.keys(DEFAULT_HOURS);
const dayName = (day) => day[0].toUpperCase() + day.slice(1);

const STEPS = ['Your business', 'Opening hours', 'First product'];
const DONE = 4;
const BUSINESS_FIELDS = ['name', 'business_type', 'description', 'location', 'phone', 'email', 'website'];

function TextArea({ label, hint, ...props }) {
  return (
    <label className="ob-area">
      <span>{label}</span>
      <textarea {...props} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** What customers will see, filled in while the owner types. */
function ChatPreview({ biz, hours, product }) {
  const name = biz.name.trim() || 'Your business';
  const openDays = DAYS.filter(d => !hours[d].closed);
  const first = openDays[0] && hours[openDays[0]];
  const sameHours = first && openDays.every(d => hours[d].open === first.open && hours[d].close === first.close);
  const hoursText = !first ? 'Closed every day'
    : `Open ${openDays.length === 7 ? 'every day' : `${openDays.length} ${openDays.length === 1 ? 'day' : 'days'} a week`}${sameHours ? `, ${first.open} – ${first.close}` : ''}`;
  return (
    <div className="ob-phone" aria-hidden="true">
      <div className="ob-phone-head">
        <span className="lp-logo-mark">{name[0].toUpperCase()}</span>
        <div><b>{name}</b><small>{biz.business_type || 'AI assistant replies any time'}</small></div>
      </div>
      <div className="ob-facts">
        <span><MapPinIcon size={14} />{biz.location.trim() || 'Your location'}</span>
        <span><ClockIcon size={14} />{hoursText}</span>
      </div>
      <div className="au-chat">
        <div className="us">{product.name.trim() ? `How much is ${product.name.trim()}?` : 'ሰላም! What do you sell?'}</div>
        <div className="them">
          {!product.name.trim() ? (biz.description.trim() || 'Your assistant answers here, using what you enter.')
            : product.price ? `${product.name.trim()} is ${Number(product.price).toLocaleString('en-US')} Birr.`
              : `Yes, we have ${product.name.trim()}.`}
        </div>
      </div>
      <div className="ob-phone-input">Ask in Amharic or English<SendIcon size={15} /></div>
    </div>
  );
}

function BusinessStep({ biz, setBiz, loading, onSubmit }) {
  const field = (key) => ({ value: biz[key], onChange: (e) => setBiz(b => ({ ...b, [key]: e.target.value })) });
  return (
    <form onSubmit={onSubmit}>
      <AuthField label="Business name" {...field('name')} placeholder="e.g. Addis Coffee & Roastery" autoComplete="organization" />
      <fieldset className="ob-types">
        <legend>What kind of business is it?</legend>
        {BUSINESS_TYPES.map(type => (
          <label key={type}>
            <input type="radio" name="business_type" checked={biz.business_type === type} onChange={() => setBiz(b => ({ ...b, business_type: type }))} />
            <span>{type}</span>
          </label>
        ))}
      </fieldset>
      <div className="ob-two">
        <AuthField label="Phone number" type="tel" {...field('phone')} placeholder="+251 9XX XXX XXX" autoComplete="tel" required={false} />
        <AuthField label="Location" {...field('location')} placeholder="e.g. Bole, Addis Ababa" required={false} />
      </div>
      <TextArea label="What do you do?" hint="Your assistant uses this to answer customers." rows={3} {...field('description')} placeholder="e.g. We roast Ethiopian coffee and deliver in Addis Ababa." />
      <details className="ob-more">
        <summary>Add email and website (optional)</summary>
        <div className="ob-two">
          <AuthField label="Business email" type="email" {...field('email')} placeholder="info@yourbusiness.com" required={false} />
          <AuthField label="Website" {...field('website')} placeholder="yourbusiness.com" required={false} />
        </div>
      </details>
      <AuthSubmit loading={loading} loadingText="Saving…">Continue</AuthSubmit>
    </form>
  );
}

function HoursStep({ hours, setHours, loading, onSubmit, onSkip }) {
  const setDay = (day, change) => setHours(hs => ({ ...hs, [day]: { ...hs[day], ...change } }));
  const firstOpen = DAYS.find(d => !hours[d].closed);
  const copyToAll = () => setHours(hs => Object.fromEntries(DAYS.map(d => [
    d, hs[d].closed ? hs[d] : { ...hs[d], open: hs[firstOpen].open, close: hs[firstOpen].close },
  ])));
  return (
    <form onSubmit={onSubmit}>
      <div className="ob-hours">
        {DAYS.map(day => {
          const h = hours[day];
          return (
            <div key={day} className="ob-day">
              <label className="ob-switch">
                <input type="checkbox" role="switch" checked={!h.closed} onChange={e => setDay(day, { closed: !e.target.checked })} />
                <i /><span>{dayName(day)}</span>
              </label>
              {h.closed ? <em>Closed</em> : (
                <div className="ob-times">
                  <input type="time" aria-label={`${dayName(day)} opens at`} value={h.open} onChange={e => setDay(day, { open: e.target.value })} required />
                  <span>to</span>
                  <input type="time" aria-label={`${dayName(day)} closes at`} value={h.close} onChange={e => setDay(day, { close: e.target.value })} required />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {firstOpen && <button type="button" className="ob-text-btn" onClick={copyToAll}>Use {dayName(firstOpen)}'s hours for every open day</button>}
      <AuthSubmit loading={loading} loadingText="Saving…">Continue</AuthSubmit>
      <button type="button" className="ob-skip" disabled={loading} onClick={onSkip}>Skip for now</button>
    </form>
  );
}

function ProductStep({ product, setProduct, loading, onSubmit, onSkip }) {
  const field = (key) => ({ value: product[key], onChange: (e) => setProduct(p => ({ ...p, [key]: e.target.value })) });
  return (
    <form onSubmit={onSubmit}>
      <AuthField label="Product or service" {...field('name')} placeholder="e.g. Latte Coffee" />
      <div className="ob-two">
        <AuthField label="Price in Birr" type="number" min="0" step="0.01" inputMode="decimal" {...field('price')} placeholder="e.g. 120" hint="Leave empty if it varies." required={false} />
        <AuthField label="Category" {...field('category')} placeholder="e.g. Drinks" required={false} />
      </div>
      <TextArea label="Description (optional)" rows={2} {...field('description')} placeholder="What is it? Who is it for?" />
      <AuthSubmit loading={loading} loadingText="Finishing…">Finish setup</AuthSubmit>
      <button type="button" className="ob-skip" disabled={loading} onClick={onSkip}>Skip for now</button>
    </form>
  );
}

function DoneStep({ url, onDashboard }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch { /* the link stays visible to copy by hand */ }
  };
  return (
    <div className="ob-done">
      <div className="ob-link">
        <code>{url}</code>
        <button type="button" onClick={copy}>{copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}<span role="status">{copied ? 'Copied' : 'Copy'}</span></button>
      </div>
      <div className="ob-share">
        <a href={`https://t.me/share/url?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><SendIcon size={16} />Share on Telegram</a>
        <a href={url} target="_blank" rel="noopener noreferrer">Open chat page</a>
      </div>
      <button type="button" className="lp-btn lp-btn--blue au-submit" onClick={onDashboard}>Go to dashboard</button>
    </div>
  );
}

const TEXT = {
  1: ['Tell us about your business', 'Only the name is required. You can change everything later.'],
  2: ['When are you open?', 'Customers often ask this first.'],
  3: ['Add something you sell', 'One is enough to start. Add the rest from your dashboard.'],
  [DONE]: ['Your chat page is ready', 'Send this link to customers, or put it on your social media pages.'],
};

export default function OnboardingPage() {
  const { business, refreshBusiness, logout } = useAuth();
  const navigate = useNavigate();
  // The business as it was when the page opened. An owner who already created
  // one resumes at step 2, since creating a second is refused.
  const [existing] = useState(business);
  const [step, setStep] = useState(existing ? 2 : 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [biz, setBiz] = useState(() => Object.fromEntries(BUSINESS_FIELDS.map(k => [k, existing?.[k] || ''])));
  const [hours, setHours] = useState(() => ({ ...DEFAULT_HOURS, ...existing?.opening_hours }));
  const [product, setProduct] = useState({ name: '', price: '', description: '', category: '' });
  const productSaved = useRef(false); // a retry must not add it twice
  const headingRef = useRef(null);
  const shownStep = useRef(step);

  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  const goTo = (next) => { setError(''); setStep(next); };

  /** Runs a save, then moves on. On failure the owner stays on the step. */
  const save = async (action, next, fallback) => {
    setError('');
    setLoading(true);
    try {
      await action();
      setStep(next);
    } catch (err) {
      setError(err.response?.data?.error || fallback);
    }
    setLoading(false);
  };

  const saveBusiness = (e) => {
    e.preventDefault();
    if (!biz.name.trim()) { setError('Business name is required'); return; }
    save(async () => {
      if (business) await api.put('/business', biz); // came back to this step
      else await api.post('/business', { ...biz, opening_hours: hours, currency: 'ETB' });
      await refreshBusiness();
    }, 2, 'Your business could not be saved. Please try again.');
  };

  const saveHours = (e) => {
    e.preventDefault();
    save(() => api.put('/business', { opening_hours: hours }), 3, 'The hours could not be saved. Please try again.');
  };

  const finish = (withProduct) => save(async () => {
    if (withProduct && !productSaved.current) {
      await api.post('/products', {
        ...product,
        name: product.name.trim(),
        price: product.price === '' ? null : Number(product.price), // empty means "ask us", not free
        currency: 'ETB',
      });
      productSaved.current = true;
    }
    await api.put('/business', { onboarding_completed: true });
    await refreshBusiness();
  }, DONE, 'Setup could not be finished. Please try again.');

  const saveProduct = (e) => {
    e.preventDefault();
    if (!product.name.trim()) { setError('Product name is required'); return; }
    finish(true);
  };

  if (existing?.onboarding_completed) return <Navigate to="/dashboard" replace />;

  const [title, subtitle] = TEXT[step];
  return (
    <div className="lp au ob">
      <main className="au-main">
        <header className="au-top">
          <span className="lp-logo"><span className="lp-logo-mark">B</span>BizAI</span>
          <button type="button" className="au-back ob-logout" onClick={logout}>Log out</button>
        </header>
        <div className="au-body">
          <ol className="ob-progress" aria-label="Setup progress">
            {STEPS.map((label, i) => (
              <li key={label} className={step > i + 1 ? 'done' : step === i + 1 ? 'now' : ''} aria-current={step === i + 1 ? 'step' : undefined}>
                <i />{step > i + 1 && <CheckIcon size={14} />}{label}
              </li>
            ))}
          </ol>
          {(step === 2 || step === 3) && (
            <button type="button" className="ob-text-btn ob-prev" disabled={loading} onClick={() => goTo(step - 1)}><ArrowLeftIcon size={15} />Back</button>
          )}
          <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
          <p className="au-sub">{subtitle}</p>
          <div role="alert">{error && <div className="au-error">{error}</div>}</div>
          {step === 1 && <BusinessStep biz={biz} setBiz={setBiz} loading={loading} onSubmit={saveBusiness} />}
          {step === 2 && <HoursStep hours={hours} setHours={setHours} loading={loading} onSubmit={saveHours} onSkip={() => goTo(3)} />}
          {step === 3 && <ProductStep product={product} setProduct={setProduct} loading={loading} onSubmit={saveProduct} onSkip={() => finish(false)} />}
          {step === DONE && <DoneStep url={`${window.location.origin}/c/${business?.slug}`} onDashboard={() => navigate('/dashboard')} />}
        </div>
      </main>
      <aside className="au-side">
        <div className="lp-curtain" />
        <div className="au-side-text">
          <h2>{step === DONE ? 'Open for Questions' : 'What Customers See'}</h2>
          <p>{step === DONE ? 'Customers can message you from now on.' : 'This preview fills in as you type.'}</p>
        </div>
        <LightFountain />
        <div className="au-panel"><ChatPreview biz={biz} hours={hours} product={product} /></div>
      </aside>
    </div>
  );
}
