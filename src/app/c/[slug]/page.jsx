'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import api from '@/lib/api';
import { DAYS, ethiopianTimeInEnglish, hoursOn, openStatus, shopClock, weekdayOf } from '@/lib/ethiopianTime';
import usePolling from '@/lib/usePolling';
import { ArrowRightIcon, CalendarIcon, CheckIcon, ClockIcon, MapPinIcon, MessagesIcon, PackageIcon, PayoutsIcon, PhoneIcon, SendIcon, ShareIcon, UsersIcon, XIcon } from '@/components/icons/Icons';

const WELCOME = "Hello! I'm the AI assistant here. Ask me anything, in Amharic or English.";
const WELCOME_NO_AI = 'Hello! Leave us a message and we will get back to you.';
const QUESTIONS = [['What are your prices?', PackageIcon], ['What are your hours?', ClockIcon], ['Where are you located?', MapPinIcon], ['How do I pay?', PayoutsIcon]];

function formatPrice({ price, currency }) {
  if (price === null || price === undefined || price === '') return '';
  return `${Number(price).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${!currency || currency === 'ETB' ? 'Birr' : currency}`;
}

function Field({ label, ...input }) {
  return <label className="ct-field"><span>{label}</span><input {...input} /></label>;
}

function FormCard({ title, error, onClose, onSubmit, loading, submitText, loadingText, children }) {
  return (
    <form className="ct-form" onSubmit={onSubmit}>
      <div className="ct-form-head">
        <strong>{title}</strong>
        <button type="button" aria-label="Close" onClick={onClose}><XIcon size={17} /></button>
      </div>
      <div role="alert">{error && <div className="ct-error">{error}</div>}</div>
      {children}
      <button type="submit" className="lp-btn lp-btn--blue" disabled={loading}>{loading ? loadingText : submitText}</button>
      <p className="ct-hint">Your details are saved for this shop. <Link href="/privacy" target="_blank">Privacy</Link></p>
    </form>
  );
}

function LeadForm({ onCapture, onClose }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const h = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (!form.phone.trim() && !form.email.trim()) {
      setError('Please add a phone number or an email');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await onCapture(form);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not send your details. Please try again.');
      setLoading(false);
    }
  };
  return (
    <FormCard title="Leave your contact info" error={error} onClose={onClose} onSubmit={submit} loading={loading} submitText="Send details" loadingText="Sending…">
      <Field label="Name" value={form.name} onChange={h('name')} placeholder="Your name" autoComplete="name" required />
      <Field label="Phone" type="tel" value={form.phone} onChange={h('phone')} placeholder="Phone number" autoComplete="tel" />
      <Field label="Email" type="email" value={form.email} onChange={h('email')} placeholder="Email" autoComplete="email" />
    </FormCard>
  );
}

/** Which clock the time is on, and whether the shop is open then. Only a note: the shop itself decides. */
function BookingTimeNote({ date, time, openingHours }) {
  const day = weekdayOf(date);
  const closed = day && time && openStatus(openingHours, { day, time })?.open === false;
  return (
    <div className="ct-hint" role="status">
      <p>{time ? '' : 'Use the international clock. '}{time || '09:00'} is {ethiopianTimeInEnglish(time || '09:00')}.</p>
      {closed && <p className="ct-warn">The shop is usually closed at this time. You can still ask for it.</p>}
    </div>
  );
}

function AppointmentForm({ slug, openingHours, onBooked, onClose }) {
  const [form, setForm] = useState({ customer_name: '', customer_phone: '', service: '', date: '', start_time: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const h = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.post(`/public/appointments/${slug}`, form);
      onBooked();
    } catch (err) {
      setError(err.response?.data?.error || 'Booking failed');
      setLoading(false);
    }
  };

  return (
    <FormCard title="Book an appointment" error={error} onClose={onClose} onSubmit={submit} loading={loading} submitText="Request booking" loadingText="Booking…">
      <Field label="Name" value={form.customer_name} onChange={h('customer_name')} placeholder="Your name" autoComplete="name" required />
      <Field label="Phone" type="tel" value={form.customer_phone} onChange={h('customer_phone')} placeholder="Phone number" autoComplete="tel" required />
      <Field label="What is it for?" value={form.service} onChange={h('service')} placeholder="Service / purpose" />
      <div className="ct-two">
        <Field label="Date" type="date" value={form.date} onChange={h('date')} required />
        <Field label="Time" type="time" value={form.start_time} onChange={h('start_time')} required />
      </div>
      <BookingTimeNote date={form.date} time={form.start_time} openingHours={openingHours} />
    </FormCard>
  );
}

function Product({ product, onAsk }) {
  const [noImage, setNoImage] = useState(!product.image_url);
  return (
    <button type="button" className="ct-product" onClick={() => onAsk(`Tell me about ${product.name}`)}>
      {!noImage && <img src={product.image_url} alt="" loading="lazy" onError={() => setNoImage(true)} />}
      <span><b>{product.name}</b>{product.description && <small>{product.description}</small>}</span>
      <em>{formatPrice(product)}</em>
    </button>
  );
}

/** Opens the phone's own share menu, or copies the link where there is none. */
function ShareButton({ business }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/c/${business.slug}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ title: business.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* closed the menu, or copying is not allowed */ }
  };
  return (
    <button type="button" className="ct-share" onClick={share} aria-label="Share this page">
      {copied ? <CheckIcon size={16} /> : <ShareIcon size={16} />}<span role="status">{copied ? 'Link copied' : 'Share'}</span>
    </button>
  );
}

/** What a customer sees before the first message. */
function Welcome({ business, initial, text, questions, products, onAsk }) {
  return (
    <div className="ct-start">
      <span className="ct-start-mark" aria-hidden="true">{initial}</span>
      <h2>Welcome to {business.name}</h2>
      <p>{text}</p>
      {products.length > 0 && (
        <div className="ct-strip" aria-label="Products and services">
          {products.slice(0, 8).map(p => <Product key={p.id} product={p} onAsk={onAsk} />)}
        </div>
      )}
      <div className="ct-questions">
        {questions.map(([q, Icon]) => (
          <button type="button" key={q} onClick={() => onAsk(q)}><Icon size={18} /><span>{q}</span><ArrowRightIcon size={16} /></button>
        ))}
      </div>
    </div>
  );
}

function ShopInfo({ business, products, onAsk, onClose }) {
  const today = shopClock().day;
  const days = DAYS.filter(d => hoursOn(business.opening_hours, d));
  const hoursText = (h) => (h.closed ? 'Closed' : `${h.open} – ${h.close}`);
  const now = hoursOn(business.opening_hours, today);
  return (
    <aside className="ct-info" aria-label="About this business">
      <button type="button" className="ct-info-close" onClick={onClose}><XIcon size={17} />Back to chat</button>
      {business.description && <section><h2>About</h2><p>{business.description}</p></section>}
      {(business.location || business.phone) && (
        <ul className="ct-contact">
          {business.location && <li><MapPinIcon size={17} />{business.location}</li>}
          {business.phone && <li><PhoneIcon size={17} /><a href={`tel:${business.phone.replace(/[^+\d]/g, '')}`}>{business.phone}</a></li>}
        </ul>
      )}
      {business.delivery_info && <section><h2>Delivery</h2><p>{business.delivery_info}</p></section>}
      {business.payment_info && <section><h2>How to pay</h2><p>{business.payment_info}</p></section>}
      {days.length > 0 && (
        <details className="ct-hours">
          <summary><ClockIcon size={17} /><span>Opening hours{now && <small>Today: {hoursText(now)}</small>}</span></summary>
          <dl>
            {days.map(d => {
              const h = hoursOn(business.opening_hours, d);
              return <div key={d} className={d === today ? 'today' : ''}><dt>{d}</dt><dd>{hoursText(h)}</dd></div>;
            })}
          </dl>
        </details>
      )}
      {products.length > 0 && (
        <section>
          <h2>Products and services</h2>
          {products.map(p => <Product key={p.id} product={p} onAsk={onAsk} />)}
        </section>
      )}
    </aside>
  );
}

export default function PublicWidgetPage() {
  const { slug } = useParams();
  const params = useSearchParams();
  const embedded = params.get('widget') === '1'; // inside widget.js on another website
  const [business, setBusiness] = useState(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [bizLoading, setBizLoading] = useState(true);
  const [problem, setProblem] = useState(''); // 'missing' or 'offline'
  const [products, setProducts] = useState([]);
  const [faqs, setFaqs] = useState([]);
  const [showInfo, setShowInfo] = useState(false); // phones only

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [convId, setConvId] = useState(null);
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [showApptForm, setShowApptForm] = useState(false);
  const [leadCaptured, setLeadCaptured] = useState(false);
  const [apptBooked, setApptBooked] = useState(false);
  const listRef = useRef(null);
  const shown = useRef(new Set()); // IDs of messages already on the page
  const sendingRef = useRef(false);
  const [cameFor, setCameFor] = useState(params.get('product')); // from "Ask the shop" under a product, until the first message

  // Kept for this browser tab only, so a reload does not lose the chat.
  const storageKey = `bizai_chat_${slug}`;

  const restored = useRef(true); // false until a saved chat has been loaded

  /** Loads a saved chat the first time, and later adds what is new in it. */
  const fetchChat = async (id) => {
    const { data } = await api.get(`/public/chat/${slug}/${id}`);
    if (sendingRef.current) return; // the answer on its way brings its own IDs
    const all = data.data.messages;
    if (!restored.current) {
      restored.current = true;
      setMessages(ms => [ms[0], ...all]); // after the welcome text
    } else {
      // What the customer wrote is already on the page.
      const fresh = all.filter(m => !shown.current.has(m.id) && m.role !== 'user');
      if (fresh.length) setMessages(ms => [...ms, ...fresh]);
    }
    all.forEach(m => shown.current.add(m.id));
    if (data.data.has_contact) setLeadCaptured(true);
  };

  usePolling(async () => {
    if (convId && !sendingRef.current) await fetchChat(convId).catch(() => {});
  }, 8000);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get(`/public/business/${slug}`);
        if (data.success && data.data?.business) {
          setBusiness(data.data.business);
          setAiEnabled(!!data.data.ai_enabled);
          setProducts(data.data.products || []);
          setFaqs(data.data.faqs || []);
          setMessages([{ role: 'assistant', content: data.data.ai_enabled ? WELCOME : WELCOME_NO_AI }]);
          shown.current = new Set();
          const previous = sessionStorage.getItem(storageKey);
          if (previous) {
            restored.current = false;
            const gone = await fetchChat(previous).then(() => false, (err) => err.response?.status === 404);
            if (gone) {
              restored.current = true;
              sessionStorage.removeItem(storageKey); // start a new chat
            } else {
              setConvId(previous); // if loading failed, polling tries again
            }
          }
        } else {
          setProblem('missing');
        }
      } catch (err) {
        setProblem(err.response?.status === 404 ? 'missing' : 'offline');
      }
      setBizLoading(false);
    };
    load();
  }, [slug]);

  useEffect(() => {
    if (messages.length <= 1 && !sending && !showLeadForm && !showApptForm) return; // the welcome is read from the top
    // Scrolls only the chat, never the website the chat is embedded in.
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending, showLeadForm, showApptForm]);

  const asksAbout = products.find(p => p.id === cameFor);

  const send = async (text) => {
    const msg = text || input.trim();
    if (!msg || sending) return;
    if (!text) setInput('');
    setShowInfo(false);
    setSendError('');
    const sent = { role: 'user', content: msg };
    setMessages(ms => [...ms, sent]);
    setSending(true);
    sendingRef.current = true;

    try {
      const { data } = await api.post(`/public/chat/${slug}`, {
        message: msg,
        conversation_id: convId,
        ...(asksAbout && { product_id: asksAbout.id }),
      });
      if (data.success) {
        setCameFor(null);
        const reply = data.data;
        if (reply.conversation_id !== convId) {
          setConvId(reply.conversation_id);
          sessionStorage.setItem(storageKey, reply.conversation_id);
        }
        [reply.sent_message_id, reply.message_id].forEach(id => id && shown.current.add(id));
        if (reply.reply) {
          setMessages(ms => [...ms, { role: 'assistant', content: reply.reply }]);
        } else if (reply.ai_status === 'paused') {
          const note = `Your message was sent to ${business.name}. Their reply will appear here.`;
          setMessages(ms => (ms.some(m => m.content === note) ? ms : [...ms, { role: 'assistant', content: note }]));
        }

        // The server asks for contact details once the customer is engaged
        if (reply.capture_lead && !leadCaptured) setShowLeadForm(true);
      }
    } catch (err) {
      const refused = err.response?.status >= 400 && err.response.status < 500;
      // Refused messages were not saved. Others may have been, and their answer can still arrive.
      if (refused) setMessages(ms => ms.filter(m => m !== sent));
      setSendError((refused && err.response.data?.error)
        || (err.response ? 'Something went wrong. Please send your message again.' : 'No connection. Check your internet and send your message again.'));
      setInput(now => (now.trim() ? `${msg}\n${now}` : msg)); // nobody has to type it again
    }
    sendingRef.current = false;
    setSending(false);
  };

  const captureLead = async (form) => {
    const asked = messages.filter(m => m.role === 'user').slice(-3).map(m => m.content).join(' | ');
    await api.post(`/public/leads/${slug}`, { ...form, interest: asked.slice(0, 500), conversation_id: convId });
    setShowLeadForm(false);
    setLeadCaptured(true);
    setMessages(ms => [...ms, { role: 'assistant', content: `Thank you, ${form.name}! We've saved your contact and will reach out soon.` }]);
  };

  if (bizLoading) {
    return <div className="lp ct-state" role="status"><span className="ct-spinner" />Loading…</div>;
  }

  if (problem) {
    return (
      <div className="lp ct-state">
        <h1>{problem === 'missing' ? 'Business not found' : 'This page could not load'}</h1>
        <p>{problem === 'missing' ? 'This link may be wrong, or the business is no longer here.' : 'Check your internet connection and try again.'}</p>
        {problem === 'offline' && <button type="button" className="lp-btn lp-btn--blue" onClick={() => window.location.reload()}>Try again</button>}
      </div>
    );
  }

  const initial = business.name?.[0]?.toUpperCase() || 'B';
  const status = openStatus(business.opening_hours, shopClock());
  const fresh = messages.length <= 1 && !sending;
  // The shop's own questions first, if they are short enough for a button.
  const questions = [...faqs.filter(f => f.question.length <= 45).slice(0, 4).map(f => [f.question, MessagesIcon]), ...QUESTIONS].slice(0, 4);
  const start = fresh && !showLeadForm && !showApptForm;
  const canCall = !!business.ai_can_capture_leads && !leadCaptured;
  const canBook = !!business.ai_can_create_appointments && !apptBooked;

  return (
    <div className={`lp ct${embedded ? ' ct--embedded' : ''}${showInfo ? ' ct--info' : ''}`}>
      <header className="ct-head">
        <span className="ct-mark">{initial}</span>
        <div className="ct-name">
          <h1>{business.name} <small>@{business.slug}</small></h1>
          <p>
            {status && <span className={status.open ? 'open' : ''}>{status.text}</span>}
            <span>{aiEnabled ? 'AI assistant replies any time' : 'Leave us a message'}</span>
          </p>
        </div>
        {!embedded && <ShareButton business={business} />}
        <button type="button" className="ct-info-btn" aria-expanded={showInfo} onClick={() => setShowInfo(s => !s)}>Shop info</button>
      </header>

      <ShopInfo business={business} products={products} onAsk={send} onClose={() => setShowInfo(false)} />

      <main className="ct-chat">
        <div className={`ct-list${start ? ' ct-list--start' : ''}`} ref={listRef}>
          <div className="ct-messages" role="log" aria-live="polite">
            {!start && messages.map((m, i) => (
              <div key={i} className={`ct-msg ct-msg--${m.role === 'user' ? 'user' : 'shop'}`}>
                {m.role !== 'user' && <span className="ct-avatar" aria-hidden="true">{initial}</span>}
                <div className="ct-bubble">
                  {m.role === 'owner' && <small>{business.name} (staff)</small>}
                  {m.content}
                </div>
              </div>
            ))}
            {sending && (
              <div className="ct-msg ct-msg--shop">
                <span className="ct-avatar" aria-hidden="true">{initial}</span>
                <div className="ct-bubble ct-typing" aria-label="Writing a reply"><i /><i /><i /></div>
              </div>
            )}
          </div>

          {start && <Welcome business={business} initial={initial} text={asksAbout ? `What would you like to know about ${asksAbout.name}?` : messages[0]?.content} questions={questions} products={products} onAsk={send} />}

          {showLeadForm && !leadCaptured && <LeadForm onCapture={captureLead} onClose={() => setShowLeadForm(false)} />}
          {showApptForm && !apptBooked && (
            <AppointmentForm
              slug={slug}
              openingHours={business.opening_hours}
              onClose={() => setShowApptForm(false)}
              onBooked={() => {
                setApptBooked(true);
                setShowApptForm(false);
                setMessages(ms => [...ms, { role: 'assistant', content: 'Your booking request was sent. The business will confirm it shortly.' }]);
              }}
            />
          )}
        </div>

        <div className="ct-bottom">
          {(canBook || canCall) && (
            <div className="ct-actions">
              {canBook && (
                <button type="button" aria-expanded={showApptForm} onClick={() => { setShowLeadForm(false); setShowApptForm(s => !s); }}>
                  <CalendarIcon size={15} />Book appointment
                </button>
              )}
              {canCall && (
                <button type="button" aria-expanded={showLeadForm} onClick={() => { setShowApptForm(false); setShowLeadForm(s => !s); }}>
                  <UsersIcon size={15} />Leave contact
                </button>
              )}
            </div>
          )}
          <div role="alert">{sendError && <div className="ct-error">{sendError}</div>}</div>
          {/* Above the box, because a phone's keyboard can cover what is below it. */}
          <p className="ct-powered">An AI answers here. Powered by <Link href="/" target="_blank">Sellumi.ai</Link> · <Link href="/privacy" target="_blank">Privacy</Link> · <Link href="/terms" target="_blank">Terms</Link></p>
          <div className="ct-input">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
              placeholder="Ask in Amharic or English"
              aria-label="Your message"
              rows={1}
            />
            <button type="button" aria-label="Send" onClick={() => send()} disabled={!input.trim() || sending}><SendIcon size={18} /></button>
          </div>
        </div>
      </main>
    </div>
  );
}
