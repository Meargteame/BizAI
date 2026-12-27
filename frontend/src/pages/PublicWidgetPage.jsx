import React, { useEffect, useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import api from '../lib/api';
import usePolling from '../lib/usePolling';
import { SendIcon, CalendarIcon } from '../components/icons/Icons';

const WELCOME = "👋 Hello! I'm your AI assistant. How can I help you today?\n\nSelam! AI assistant neger. Hulum nen metaheQ yiChalal? 🇪🇹";

function LeadForm({ onCapture }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const h = (k, v) => setForm(f => ({ ...f, [k]: v }));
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
    <div className="bz-card" style={{ margin: '12px 0' }}>
      <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>Leave your contact info</div>
      {error && <div className="bz-error-box" style={{ marginBottom: 10 }}>⚠ {error}</div>}
      <form className="bz-stack" style={{ gap: 10 }} onSubmit={submit}>
        <input className="bz-input" value={form.name} onChange={e => h('name', e.target.value)} placeholder="Your name" required />
        <input className="bz-input" value={form.phone} onChange={e => h('phone', e.target.value)} placeholder="Phone number" />
        <input className="bz-input" type="email" value={form.email} onChange={e => h('email', e.target.value)} placeholder="Email" />
        <button type="submit" className="bz-btn bz-btn--primary bz-btn--full" disabled={loading}>
          {loading ? 'Sending…' : 'Send details'}
        </button>
      </form>
    </div>
  );
}

function AppointmentForm({ slug, onBooked }) {
  const [form, setForm] = useState({ customer_name: '', customer_phone: '', service: '', date: '', start_time: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const h = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.post(`/public/appointments/${slug}`, form);
      onBooked();
    } catch (err) {
      setError(err.response?.data?.error || 'Booking failed');
    }
    setLoading(false);
  };

  return (
    <div className="bz-card" style={{ margin: '12px 0' }}>
      <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 14 }}>Book an appointment</div>
      {error && <div className="bz-error-box" style={{ marginBottom: 10 }}>⚠ {error}</div>}
      <form className="bz-stack" style={{ gap: 10 }} onSubmit={submit}>
        <input className="bz-input" value={form.customer_name} onChange={e => h('customer_name', e.target.value)} placeholder="Your name" required />
        <input className="bz-input" value={form.customer_phone} onChange={e => h('customer_phone', e.target.value)} placeholder="Phone number" required />
        <input className="bz-input" value={form.service} onChange={e => h('service', e.target.value)} placeholder="Service / purpose" />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <input className="bz-input" type="date" value={form.date} onChange={e => h('date', e.target.value)} required />
          <input className="bz-input" type="time" value={form.start_time} onChange={e => h('start_time', e.target.value)} required />
        </div>
        <button type="submit" className="bz-btn bz-btn--primary bz-btn--full" disabled={loading}>
          {loading ? <span className="bz-spinner" /> : null}
          {loading ? 'Booking…' : 'Request booking'}
        </button>
      </form>
    </div>
  );
}

export default function PublicWidgetPage() {
  const { slug } = useParams();
  const [business, setBusiness] = useState(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [bizLoading, setBizLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [convId, setConvId] = useState(null);
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [showApptForm, setShowApptForm] = useState(false);
  const [leadCaptured, setLeadCaptured] = useState(false);
  const [apptBooked, setApptBooked] = useState(false);
  const bottomRef = useRef(null);
  const shown = useRef(new Set()); // IDs of messages already on the page
  const sendingRef = useRef(false);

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
          setMessages([{ role: 'assistant', content: `${WELCOME}\n\n— ${data.data.business.name}` }]);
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
          setNotFound(true);
        }
      } catch {
        setNotFound(true);
      }
      setBizLoading(false);
    };
    load();
  }, [slug]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, showLeadForm, showApptForm]);

  const send = async (text) => {
    const msg = text || input.trim();
    if (!msg || sending) return;
    setInput('');
    setMessages(ms => [...ms, { role: 'user', content: msg }]);
    setSending(true);
    sendingRef.current = true;

    try {
      const { data } = await api.post(`/public/chat/${slug}`, {
        message: msg,
        conversation_id: convId,
      });
      if (data.success) {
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
    } catch {
      setMessages(ms => [...ms, { role: 'assistant', content: 'Sorry, I had trouble responding. Please try again.' }]);
    }
    sendingRef.current = false;
    setSending(false);
  };

  const captureLead = async (form) => {
    const asked = messages.filter(m => m.role === 'user').slice(-3).map(m => m.content).join(' | ');
    await api.post(`/public/leads/${slug}`, { ...form, interest: asked.slice(0, 500), conversation_id: convId });
    setShowLeadForm(false);
    setLeadCaptured(true);
    setMessages(ms => [...ms, { role: 'assistant', content: `Thank you, ${form.name}! We've saved your contact and will reach out soon. 😊` }]);
  };

  if (bizLoading) {
    return (
      <div className="bz-loading-page">
        <div className="bz-spinner bz-spinner--lg" />
        <span>Loading…</span>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="bz-loading-page" style={{ flexDirection: 'column', gap: 16 }}>
        <div style={{ fontSize: 48 }}>🔍</div>
        <div style={{ fontSize: 20, fontWeight: 700 }}>Business not found</div>
        <div style={{ color: 'var(--text-secondary)' }}>This link may be invalid or the business has been removed.</div>
      </div>
    );
  }

  return (
    <div className="bz-widget-page">
      {/* Header */}
      <div className="bz-widget-header">
        <div className="bz-widget-business-mark">
          {business?.name?.[0]?.toUpperCase() || 'B'}
        </div>
        <div>
          <div className="bz-widget-biz-name">{business?.name}</div>
          <div className="bz-widget-status">
            {aiEnabled && <span className="bz-dot" />}
            {aiEnabled ? 'AI Assistant online' : 'Leave us a message'}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {business?.ai_can_capture_leads && !leadCaptured && (
            <button className="bz-btn bz-btn--secondary bz-btn--sm" onClick={() => setShowLeadForm(s => !s)}>
              Leave contact
            </button>
          )}
          {business?.ai_can_create_appointments && !apptBooked && (
            <button className="bz-btn bz-btn--secondary bz-btn--sm" onClick={() => setShowApptForm(s => !s)}>
              <CalendarIcon size={13} /> Book appointment
            </button>
          )}
        </div>
      </div>

      {/* Chat body */}
      <div className="bz-widget-body">
        {/* Messages */}
        <div className="bz-chat-messages" style={{ flex: 1 }}>
          {messages.map((m, i) => (
            <div
              key={i}
              className={`bz-message bz-message--${m.role === 'user' ? 'user' : 'assistant'}`}
            >
              {m.role !== 'user' && (
                <div className="bz-message-avatar" style={{ background: 'var(--accent)', color: 'white', flexShrink: 0 }}>
                  {business?.name?.[0]?.toUpperCase() || '✦'}
                </div>
              )}
              <div className="bz-message-bubble">
                {m.role === 'owner' && <div style={{ fontSize: 11, fontWeight: 600, marginBottom: 2 }}>{business?.name} (staff)</div>}
                {m.content}
              </div>
            </div>
          ))}

          {sending && (
            <div className="bz-message bz-message--assistant">
              <div className="bz-message-avatar" style={{ background: 'var(--accent)', color: 'white' }}>
                {business?.name?.[0]?.toUpperCase() || '✦'}
              </div>
              <div className="bz-message-bubble" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                <div className="bz-chat-typing"><span /><span /><span /></div>
              </div>
            </div>
          )}

          {/* Lead form */}
          {showLeadForm && !leadCaptured && (
            <LeadForm onCapture={captureLead} />
          )}

          {/* Appointment form */}
          {showApptForm && !apptBooked && (
            <AppointmentForm
              slug={slug}
              onBooked={() => {
                setApptBooked(true);
                setShowApptForm(false);
                setMessages(ms => [...ms, { role: 'assistant', content: '✅ Your booking request was sent. The business will confirm it shortly.' }]);
              }}
            />
          )}

          <div ref={bottomRef} />
        </div>

        {/* Quick replies */}
        {messages.length <= 1 && !sending && (
          <div style={{ padding: '0 0 10px' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              {['What are your prices?', 'What are your hours?', 'Where are you located?', 'How do I pay?'].map(q => (
                <button key={q} className="bz-btn bz-btn--secondary bz-btn--sm" onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <div className="bz-chat-input-area">
          <textarea
            className="bz-chat-textarea"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Ask a question… (English or Amharic)"
            rows={1}
            disabled={sending}
          />
          <button
            className="bz-btn bz-btn--primary bz-btn--icon"
            onClick={() => send()}
            disabled={!input.trim() || sending}
          >
            <SendIcon size={16} />
          </button>
        </div>

        <div style={{ textAlign: 'center', padding: '8px 0 16px', fontSize: 11, color: 'var(--text-muted)' }}>
          Powered by <strong style={{ color: 'var(--accent-text)' }}>BizAI</strong> · AI assistant for Ethiopian businesses
        </div>
      </div>
    </div>
  );
}
