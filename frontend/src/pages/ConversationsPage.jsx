import React, { useEffect, useState, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { MessagesIcon } from '../components/icons/Icons';

const CHANNEL_LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', web: 'Web Widget', ai_assistant: 'AI Chat', web_widget: 'Web Widget' };
const CHANNEL_BADGE = { telegram: 'info', whatsapp: 'success', web: 'accent', ai_assistant: 'muted', web_widget: 'accent' };

function ConvDetail({ conv, onClose }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get(`/conversations/${conv.id}`);
        if (data.success) setMessages(data.data?.messages || []);
      } catch {}
      setLoading(false);
    };
    load();
  }, [conv.id]);

  return (
    <div className="bz-modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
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
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {loading ? (
            <div className="bz-empty"><div className="bz-spinner" /></div>
          ) : messages.length === 0 ? (
            <div className="bz-empty"><div className="bz-empty-title">No messages</div></div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {messages.map((m, i) => (
                <div
                  key={i}
                  style={{
                    display: 'flex',
                    flexDirection: m.role === 'user' ? 'row-reverse' : 'row',
                    gap: 8,
                    maxWidth: '80%',
                    alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                  }}
                >
                  <div style={{ fontSize: 10, color: 'var(--text-muted)', alignSelf: 'flex-end', flexShrink: 0 }}>
                    {{ assistant: 'AI', system: 'Automatic notice' }[m.role] || 'Customer'}
                  </div>
                  <div style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    fontSize: 13.5,
                    lineHeight: 1.6,
                    whiteSpace: 'pre-wrap',
                    background: m.role === 'user' ? 'var(--accent)' : 'var(--bg-hover)',
                    color: m.role === 'user' ? 'white' : 'var(--text-primary)',
                    border: m.role === 'assistant' ? '1px solid var(--border)' : 'none',
                  }}>
                    {m.content}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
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

  useEffect(() => { load(); }, [load]);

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
            <div className="bz-empty-desc">Customer chats from your public page, Telegram, and WhatsApp appear here.</div>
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
                      <td style={{ fontWeight: 600 }}>{c.customer_name || c.title?.split(' ').slice(0, 3).join(' ') || 'Customer'}</td>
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

      {selected && <ConvDetail conv={selected} onClose={() => setSelected(null)} />}
    </Layout>
  );
}
