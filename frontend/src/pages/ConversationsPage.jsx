import React, { useEffect, useRef, useState, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import usePolling from '../lib/usePolling';
import { MessagesIcon, SendIcon } from '../components/icons/Icons';

const CHANNEL_LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', web: 'Web Widget', ai_assistant: 'AI Chat', web_widget: 'Web Widget' };
const CHANNEL_BADGE = { telegram: 'info', whatsapp: 'success', web: 'accent', ai_assistant: 'muted', web_widget: 'accent' };

const SENDER_LABEL = { user: 'Customer', assistant: 'AI', owner: 'You', system: 'Automatic notice' };

const isPaused = (conv) => !!conv?.ai_paused_until && new Date(conv.ai_paused_until) > new Date();

/** The customer wrote last, or only got an automatic notice. */
const needsReply = (conv) => conv.is_public && ['user', 'system'].includes(conv.last_message?.role);

function ConvDetail({ conv, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);
  const atBottom = useRef(true); // new messages must not pull the owner away from older ones
  const messages = detail?.messages || [];
  const paused = isPaused(detail);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/conversations/${conv.id}`);
      if (data.success) setDetail(data.data);
    } catch {}
    setLoading(false);
  }, [conv.id]);

  usePolling(load, 5000);

  useEffect(() => {
    if (atBottom.current) bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    }
    await load();
    setBusy(false);
  };

  const send = () => {
    if (!draft.trim() || busy) return;
    run(async () => {
      const { data } = await api.post(`/conversations/${conv.id}/reply`, { content: draft });
      setDraft(d => (d === draft ? '' : d)); // keep what was typed meanwhile
      atBottom.current = true;
      if (data.data.warning) setError(data.data.warning);
    });
  };
  const setPaused = (value) => run(() => api.put(`/conversations/${conv.id}/ai`, { paused: value }));

  return (
    <div className="bz-modal-overlay" onMouseDown={e => e.target === e.currentTarget && !draft.trim() && onClose()}>
      <div className="bz-modal bz-modal--lg" style={{ maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
        <div className="bz-modal-header" style={{ flexShrink: 0 }}>
          <div>
            <div className="bz-modal-title">{conv.title || conv.customer_name || 'Conversation'}</div>
            <div className="bz-text-xs bz-text-muted" style={{ marginTop: 2 }}>
              {CHANNEL_LABEL[conv.channel] || conv.channel} · {conv.created_at ? new Date(conv.created_at).toLocaleString() : ''}
            </div>
          </div>
          <button className="bz-modal-close" onClick={onClose}>×</button>
        </div>
        <div
          style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}
          onScroll={e => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
            atBottom.current = scrollHeight - scrollTop - clientHeight < 60;
          }}
        >
          {loading ? (
            <div className="bz-empty"><div className="bz-spinner" /></div>
          ) : !detail ? (
            <div className="bz-empty"><div className="bz-empty-title">Could not load this conversation</div></div>
          ) : messages.length === 0 ? (
            <div className="bz-empty"><div className="bz-empty-title">No messages</div></div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {messages.map((m) => (
                <div
                  key={m.id}
                  style={{
                    display: 'flex',
                    flexDirection: m.role === 'user' ? 'row-reverse' : 'row',
                    gap: 8,
                    maxWidth: '80%',
                    alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'flex-end', flexShrink: 0 }}>
                    {SENDER_LABEL[m.role] || 'Customer'}{m.delivery === 'unconfirmed' && ' · not confirmed'}
                  </div>
                  <div style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                    background: m.role === 'user' ? 'var(--accent)' : 'var(--bg-hover)',
                    color: m.role === 'user' ? 'white' : 'var(--text-primary)',
                    border: ['assistant', 'owner'].includes(m.role) ? '1px solid var(--border)' : 'none',
                  }}>
                    {m.content}
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
        {detail?.is_public && (
          <div className="bz-stack" style={{ gap: 10, flexShrink: 0, paddingTop: 12 }}>
            {!detail.ai_enabled ? (
              <span className="bz-text-xs bz-text-muted">AI replies are off. Customers only get an automatic notice until you answer.</span>
            ) : !detail.reply_problem && (
              <div className="bz-row" style={{ gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                <span className="bz-text-xs bz-text-muted">
                  {paused
                    ? `The AI is paused here until ${new Date(detail.ai_paused_until).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.`
                    : 'The AI answers here. It pauses when you reply.'}
                </span>
                <button className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => setPaused(!paused)}>
                  {paused ? 'Let AI answer' : 'Pause AI'}
                </button>
              </div>
            )}
            {error && <div className="bz-error-box">⚠ {error}</div>}
            {detail.reply_problem ? (
              <div className="bz-alert bz-alert--info">{detail.reply_problem}</div>
            ) : (
              <>
                <div className="bz-row" style={{ gap: 8, alignItems: 'flex-end' }}>
                  <textarea
                    className="bz-textarea"
                    style={{ flex: 1 }}
                    rows={2}
                    maxLength={4000}
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    placeholder="Write to the customer…"
                    aria-label="Reply"
                  />
                  <button className="bz-btn bz-btn--primary" disabled={busy || !draft.trim()} onClick={send}>
                    <SendIcon size={14} /> Send reply
                  </button>
                </div>
                {detail.channel === 'web_widget' && (
                  <span className="bz-text-xs bz-text-muted">The customer sees this only while your chat page is open in their browser.</span>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ConversationsPage() {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [filterChannel, setFilterChannel] = useState('all');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/conversations');
      if (data.success) setConversations(data.data?.conversations || data.data || []);
    } catch {}
    setLoading(false);
  }, []);

  usePolling(load, 20000);

  const channels = ['all', ...new Set(conversations.map(c => c.channel).filter(Boolean))];
  const filtered = filterChannel === 'all' ? conversations : conversations.filter(c => c.channel === filterChannel);

  return (
    <Layout title="Conversations" subtitle={`${conversations.length} total`}>
      <div className="bz-row" style={{ gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        {channels.map(ch => (
          <button
            key={ch}
            className={`bz-btn bz-btn--sm ${filterChannel === ch ? 'bz-btn--primary' : 'bz-btn--secondary'}`}
            onClick={() => setFilterChannel(ch)}
            style={{ textTransform: 'capitalize' }}
          >
            {ch === 'all' ? `All · ${conversations.length}` : (CHANNEL_LABEL[ch] || ch)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bz-empty"><div className="bz-spinner bz-spinner--lg" /></div>
      ) : filtered.length === 0 ? (
        <div className="bz-card">
          <div className="bz-empty">
            <div className="bz-empty-icon"><MessagesIcon size={24} /></div>
            <div className="bz-empty-title">No conversations yet</div>
            <div className="bz-empty-desc">Customer chats from your public page and Telegram appear here.</div>
          </div>
        </div>
      ) : (
        <div className="bz-card bz-card--flush">
          <div className="bz-table-wrap">
            <table className="bz-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Channel</th>
                  <th>Topic</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {filtered
                  .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at))
                  .map(c => (
                    <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(c)}>
                      <td style={{ fontWeight: 600 }}>
                        {c.customer_name || c.title?.split(' ').slice(0, 3).join(' ') || 'Customer'}
                        {needsReply(c) && <span className="bz-badge bz-badge--warning" style={{ marginLeft: 8 }}>Needs reply</span>}
                      </td>
                      <td><span className={`bz-badge bz-badge--${CHANNEL_BADGE[c.channel] || 'muted'}`}>{CHANNEL_LABEL[c.channel] || c.channel}</span></td>
                      <td><span className="bz-text-secondary">{c.title ? (c.title.length > 60 ? c.title.slice(0, 60) + '…' : c.title) : '—'}</span></td>
                      <td className="bz-text-muted bz-text-xs">{c.updated_at ? new Date(c.updated_at).toLocaleDateString() : '—'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selected && <ConvDetail conv={selected} onClose={() => { setSelected(null); load(); }} />}
    </Layout>
  );
}
