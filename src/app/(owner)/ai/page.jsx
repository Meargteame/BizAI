'use client';

import { useState, useRef, useEffect } from 'react';
import Layout from '@/components/layout/Layout';
import { CopyButton } from '@/components/ui/parts';
import api from '@/lib/api';
import { SendIcon, SparklesIcon } from '@/components/icons/Icons';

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
  return (
    <div className={`bz-message bz-message--${isUser ? 'user' : 'assistant'}`}>
      {!isUser && <div className="bz-message-avatar"><SparklesIcon size={14} /></div>}
      <div>
        <div className="bz-message-bubble">{msg.content}</div>
        {!isUser && !msg.failed && <CopyButton text={msg.content} className="bz-btn bz-btn--ghost bz-btn--sm" />}
      </div>
    </div>
  );
}

export default function AIChatPage() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [convId, setConvId] = useState(null);
  const list = useRef(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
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
        failed: true,
        content: err.response?.data?.error || 'Sorry, something went wrong. Please try again.',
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
    <Layout title="AI Co-Pilot">
      <div className="bz-copilot">
        {messages.length === 0 ? (
          <div className="bz-copilot-start">
            <div className="bz-orb"><SparklesIcon size={26} /></div>
            <h2>Hello! What do you need?</h2>
            <p>I know your products, leads and appointments. Write in English or Amharic.</p>
            <div className="bz-suggestions">
              {SUGGESTIONS.map(s => <button key={s} type="button" className="bz-suggestion" onClick={() => send(s)}>{s}</button>)}
            </div>
          </div>
        ) : (
          <div className="bz-chat-messages" ref={list}>
            {messages.map((m, i) => <Message key={i} msg={m} />)}
            {loading && (
              <div className="bz-message bz-message--assistant">
                <div className="bz-message-avatar"><SparklesIcon size={14} /></div>
                <div className="bz-message-bubble"><div className="bz-chat-typing"><span /><span /><span /></div></div>
              </div>
            )}
          </div>
        )}

        <div className="bz-chat-input-area">
          <textarea
            className="bz-chat-textarea"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about your business…"
            aria-label="Your question"
            rows={1}
            disabled={loading}
          />
          <button type="button" className="bz-btn bz-btn--primary bz-btn--icon" aria-label="Send" onClick={() => send()} disabled={!input.trim() || loading}>
            <SendIcon size={16} />
          </button>
        </div>
      </div>
    </Layout>
  );
}
