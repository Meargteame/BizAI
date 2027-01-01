'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Redirect from '@/components/Redirect';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import useUsername from '@/lib/useUsername';
import LightFountain from '@/components/LightFountain';
import { AuthField, AuthSubmit } from '@/components/AuthLayout';
import ComboField from '@/components/ComboField';
import { ArrowLeftIcon, CheckIcon, ClockIcon, CopyIcon, EditIcon, MapPinIcon, SendIcon } from '@/components/icons/Icons';
import { PRICES, suggestionsFor } from './suggestions';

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

const STEPS = ['Your business', 'Opening hours', 'Delivery and payment', 'First product'];
const DONE = 5;
const BUSINESS_FIELDS = ['name', 'business_type', 'description', 'location', 'phone'];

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
  const openDays = hours ? DAYS.filter(d => !hours[d].closed) : [];
  const first = openDays[0] && hours[openDays[0]];
  const sameHours = first && openDays.every(d => hours[d].open === first.open && hours[d].close === first.close);
  const hoursText = !hours ? 'Your opening hours' : !first ? 'Closed every day'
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
        <div className="us">{product.name.trim() ? `How much is ${product.name.trim()}?` : 'Hello! What do you sell?'}</div>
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

function SellingStep({ selling, setSelling, loading, onSubmit, onSkip }) {
  const field = (key) => ({ value: selling[key], onChange: (e) => setSelling(s => ({ ...s, [key]: e.target.value })), rows: 3, maxLength: 1000 });
  return (
    <form onSubmit={onSubmit}>
      <TextArea label="Do you deliver? Where, and for how much?" {...field('delivery_info')} placeholder="e.g. We deliver in Addis Ababa for 150 Birr, usually the same day." />
      <TextArea label="How do customers pay?" hint="Your assistant tells customers this, so only write what everybody may see." {...field('payment_info')} placeholder="e.g. Telebirr 0911 22 33 44 (Abeba Kebede), or cash on delivery." />
      <AuthSubmit loading={loading} loadingText="Saving…">Continue</AuthSubmit>
      <button type="button" className="ob-skip" disabled={loading} onClick={onSkip}>Skip for now</button>
    </form>
  );
}

function ProductStep({ businessType, product, setProduct, loading, onSubmit, onSkip }) {
  const { names, categories } = suggestionsFor(businessType);
  const field = (key) => ({ value: product[key], onChange: (value) => setProduct(p => ({ ...p, [key]: value })) });
  return (
    <form onSubmit={onSubmit}>
      <ComboField label="Product or service" options={names} {...field('name')} placeholder="Choose or type" required />
      <div className="ob-two">
        <ComboField label="Price in Birr" options={PRICES} type="number" min="0" step="0.01" inputMode="decimal" {...field('price')} placeholder="Choose or type" hint="Leave empty if it varies." />
        <ComboField label="Category" options={categories} {...field('category')} placeholder="Choose or type" />
      </div>
      <TextArea label="Description (optional)" rows={2} value={product.description} onChange={(e) => setProduct(p => ({ ...p, description: e.target.value }))} placeholder="What is it? Who is it for?" />
      <AuthSubmit loading={loading} loadingText="Finishing…">Finish setup</AuthSubmit>
      <button type="button" className="ob-skip" disabled={loading} onClick={onSkip}>Skip for now</button>
    </form>
  );
}

function DoneStep({ onTelegram, onDashboard }) {
  const username = useUsername();
  const start = `${window.location.origin}/shop/`;
  const url = start + username.current;
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (await username.save()) { setEditing(false); setCopied(false); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch { /* the link stays visible to copy by hand */ }
  };
  return (
    <div className="ob-done">
      <button type="button" className="lp-btn lp-btn--blue au-submit" onClick={onTelegram}>Connect Telegram</button>
      <h2>Your shop page is ready too</h2>
      {editing ? (
        <form className="ob-username" onSubmit={save}>
          <label htmlFor="username">Username</label>
          <div className="ob-link">
            <span>/c/</span>
            <input id="username" autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={30} value={username.value} onChange={e => username.change(e.target.value)} aria-describedby="username-hint" />
            <button type="submit" disabled={username.busy}>{username.busy ? 'Saving…' : 'Save'}</button>
            <button type="button" disabled={username.busy} onClick={() => { username.reset(); setEditing(false); }}>Cancel</button>
          </div>
          <small id="username-hint">3 to 30 English letters, numbers or hyphens. Links you already shared keep working.</small>
          <div role="alert">{username.error && <div className="au-error">{username.error}</div>}</div>
        </form>
      ) : <div className="ob-link">
        <code>{url}</code>
        <button type="button" onClick={() => { username.reset(); setEditing(true); }}><EditIcon size={16} />Edit</button>
        <button type="button" onClick={copy}>{copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}<span role="status">{copied ? 'Copied' : 'Copy'}</span></button>
      </div>}
      <div className="ob-share">
        <a href={`https://t.me/share/url?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer"><SendIcon size={16} />Share on Telegram</a>
        <a href={url} target="_blank" rel="noopener noreferrer">Open shop page</a>
      </div>
      <button type="button" className="ob-skip" onClick={onDashboard}>Go to dashboard</button>
    </div>
  );
}

const TEXT = {
  1: ['Tell us about your business', 'Only the name is required. You can change everything later.'],
  2: ['When are you open?', 'Customers often ask this first.'],
  3: ['Delivery and payment', 'Almost every customer asks about these.'],
  4: ['Add something you sell', 'One is enough to start. Later you can paste your whole price list under Products.'],
  [DONE]: ['Your shop is ready', 'One more thing: connect Telegram, so that your assistant answers where your customers write.'],
};

export default function OnboardingPage() {
  const { business, refreshBusiness, logout } = useAuth();
  const router = useRouter();
  // The business as it was when the page opened. An owner who already created
  // one resumes at step 2, since creating a second is refused.
  const [existing] = useState(business);
  const [step, setStep] = useState(existing ? 2 : 1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [biz, setBiz] = useState(() => Object.fromEntries(BUSINESS_FIELDS.map(k => [k, existing?.[k] || ''])));
  const [hours, setHours] = useState(() => ({ ...DEFAULT_HOURS, ...existing?.opening_hours }));
  const [selling, setSelling] = useState({ delivery_info: existing?.delivery_info || '', payment_info: existing?.payment_info || '' });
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
      const change = () => api.put('/business', biz);
      if (business) await change(); // came back to this step
      else await api.post('/business', { ...biz, currency: 'ETB' }).catch((err) => {
        if (err.response?.status !== 409) throw err;
        return change(); // an earlier try was saved, but its answer never arrived
      });
      await refreshBusiness();
    }, 2, 'Your business could not be saved. Please try again.');
  };

  const saveHours = (e) => {
    e.preventDefault();
    save(async () => {
      await api.put('/business', { opening_hours: hours });
      await refreshBusiness();
    }, 3, 'The hours could not be saved. Please try again.');
  };

  const saveSelling = (e) => {
    e.preventDefault();
    save(async () => {
      await api.put('/business', selling);
      await refreshBusiness();
    }, 4, 'This could not be saved. Please try again.');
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

  if (existing?.onboarding_completed) return <Redirect to="/dashboard" />;

  const [title, subtitle] = TEXT[step];
  // Customers see hours only once they are saved, not the ones filled in as a start.
  const shownHours = step === 2 || business?.opening_hours ? hours : null;
  return (
    <div className="lp au ob">
      <main className="au-main">
        <header className="au-top">
          <span className="lp-logo"><img className="lp-logo-mark" src="/icon.svg" alt="" width="32" height="32" />Sellumi.ai</span>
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
          {step > 1 && step < DONE && (
            <button type="button" className="ob-text-btn ob-prev" disabled={loading} onClick={() => goTo(step - 1)}><ArrowLeftIcon size={15} />Back</button>
          )}
          <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
          <p className="au-sub">{subtitle}</p>
          <div role="alert">{error && <div className="au-error">{error}</div>}</div>
          {step === 1 && <BusinessStep biz={biz} setBiz={setBiz} loading={loading} onSubmit={saveBusiness} />}
          {step === 2 && <HoursStep hours={hours} setHours={setHours} loading={loading} onSubmit={saveHours} onSkip={() => goTo(3)} />}
          {step === 3 && <SellingStep selling={selling} setSelling={setSelling} loading={loading} onSubmit={saveSelling} onSkip={() => goTo(4)} />}
          {step === 4 && <ProductStep businessType={biz.business_type} product={product} setProduct={setProduct} loading={loading} onSubmit={saveProduct} onSkip={() => finish(false)} />}
          {step === DONE && <DoneStep onTelegram={() => router.push('/integrations')} onDashboard={() => router.push('/dashboard')} />}
        </div>
      </main>
      <aside className="au-side">
        <div className="lp-curtain" />
        <div className="au-side-text">
          <h2>{step === DONE ? 'Open for Questions' : 'What Customers See'}</h2>
          <p>{step === DONE ? 'Customers can message you from now on.' : 'This preview fills in as you type.'}</p>
        </div>
        <LightFountain />
        <div className="au-panel"><ChatPreview biz={biz} hours={shownHours} product={product} /></div>
      </aside>
    </div>
  );
}
