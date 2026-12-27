import React, { useState, useRef, useEffect } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { SendIcon, SparklesIcon, CopyIcon } from '../components/icons/Icons';

const SUGGESTIONS = [
  'How many leads do I have this week?',
  'Write a Telegram promotion for my top product',
  'What are my upcoming appointments?',
  'Generate a friendly follow-up message in Amharic',
  'What products should I promote this week?',
  'Summarize today\'s customer activity',
];

function Message({ msg }) {
  const isUser = msg.role === 'user';
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(msg.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`bz-message bz-message--${isUser ? 'user' : 'assistant'}`}>
      <div className="bz-message-avatar">
        {isUser ? '👤' : '✦'}
      </div>
      <div>
        <div className="bz-message-bubble">{msg.content}</div>
        {!isUser && (
          <button
            className="bz-btn bz-btn--ghost bz-btn--icon-sm"
            onClick={copy}
            style={{ marginTop: 4, fontSize: 12, color: 'var(--text-muted)' }}
          >
            <CopyIcon size={12} />
            {copied ? ' Copied' : ' Copy'}
          </button>
        )}
      </div>
    </div>
  );
}

export default function AIChatPage() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: 'Selam! 👋 I\'m your AI business co-pilot. I know your products, customers, leads, and appointments. Ask me anything — in English or Amharic.',
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [convId, setConvId] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async (text) => {
    const msg = text || input.trim();
    if (!msg || loading) return;
    setInput('');

    setMessages(ms => [...ms, { role: 'user', content: msg }]);
    setLoading(true);

    try {
      const { data } = await api.post('/ai/chat', { message: msg, conversation_id: convId });
      if (data.success) {
        setMessages(ms => [...ms, { role: 'assistant', content: data.data.message }]);
        if (!convId) setConvId(data.data.conversation_id);
      }
    } catch (err) {
      setMessages(ms => [...ms, {
        role: 'assistant',
        content: 'Sorry, something went wrong. Check your AI API key in Settings → Integrations.',
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <Layout title="AI Co-Pilot" subtitle="Business Assistant">
      <div className="bz-chat-wrap">
        {/* Messages */}
        <div className="bz-chat-messages">
          {messages.map((m, i) => <Message key={i} msg={m} />)}

          {loading && (
            <div className="bz-message bz-message--assistant">
              <div className="bz-message-avatar">✦</div>
              <div className="bz-message-bubble" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
                <div className="bz-chat-typing">
                  <span /><span /><span />
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Suggestions (shown when only the initial message exists) */}
        {messages.length === 1 && !loading && (
          <div style={{ padding: '0 20px 12px' }}>
            <div className="bz-label" style={{ marginBottom: 10 }}>Try asking…</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {SUGGESTIONS.map(s => (
                <button key={s} className="bz-btn bz-btn--secondary bz-btn--sm" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <div className="bz-chat-input-area">
          <SparklesIcon size={18} color="var(--accent-text)" style={{ marginBottom: 12, flexShrink: 0 }} />
          <textarea
            className="bz-chat-textarea"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything about your business… (English or Amharic)"
            rows={1}
            disabled={loading}
          />
          <button
            className="bz-btn bz-btn--primary bz-btn--icon"
            onClick={() => send()}
            disabled={!input.trim() || loading}
            style={{ marginBottom: 2 }}
          >
            <SendIcon size={16} />
          </button>
        </div>
      </div>
    </Layout>
  );
}
