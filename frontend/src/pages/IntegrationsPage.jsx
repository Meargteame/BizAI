import React, { useCallback, useEffect, useState } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';

import { useAuth } from '../contexts/AuthContext';

function TelegramBot({ telegram, onChange }) {
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
      setToken('');
      await onChange();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    }
    setBusy(false);
  };
  const connect = (e) => {
    e.preventDefault();
    run(() => api.post('/integrations/telegram/connection', { token }));
  };
  const disconnect = () => {
    if (window.confirm('Disconnect this bot? It will stop answering customers.')) {
      run(() => api.delete('/integrations/telegram/connection'));
    }
  };

  return (
    <div className="bz-stack" style={{ gap: 12 }}>
      {error && <div className="bz-error-box">⚠ {error}</div>}
      {telegram.bot_username && (
        <div className="bz-row" style={{ gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span className="bz-text-sm">
            {telegram.needs_reconnect
              ? `@${telegram.bot_username} has to be connected again. Paste its token below.`
              : <>Customers can write to <a href={`https://t.me/${telegram.bot_username}`} target="_blank" rel="noopener noreferrer">@{telegram.bot_username}</a>. Their chats appear under Conversations.</>}
          </span>
          <button className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={disconnect}>Disconnect</button>
        </div>
      )}
      {(!telegram.bot_username || telegram.needs_reconnect) && (telegram.can_connect ? (
        <form className="bz-stack" style={{ gap: 10 }} onSubmit={connect}>
          <div className="bz-text-sm bz-text-secondary">
            In Telegram, open @BotFather, send /newbot and follow the steps. Then paste the token it gives you here. Treat it like a password.
          </div>
          <div className="bz-row" style={{ gap: 10 }}>
            <input
              className="bz-input"
              style={{ flex: 1 }}
              type="password"
              autoComplete="off"
              value={token}
              onChange={e => setToken(e.target.value)}
              placeholder="Bot token"
              aria-label="Bot token"
            />
            <button type="submit" className="bz-btn bz-btn--primary" disabled={busy || !token.trim()}>
              {busy ? 'Connecting…' : 'Connect bot'}
            </button>
          </div>
        </form>
      ) : (
        <div className="bz-alert bz-alert--info">
          Not available yet. The server administrator needs to set CHANNEL_WEBHOOK_SECRET and PUBLIC_URL first.
        </div>
      ))}
    </div>
  );
}

export default function IntegrationsPage() {
  const { business } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/integrations/status');
      if (data.success) setStatus(data.data);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const publicUrl = business?.slug ? `${window.location.origin}/c/${business.slug}` : null;

  return (
    <Layout title="Integrations" subtitle="Connect channels">
      <div className="bz-stack">
        {/* Public Widget */}
        <div className="bz-card">
          <div className="bz-card-header">
            <div>
              <div className="bz-card-title">Public AI Chatbot Page</div>
              <div className="bz-card-subtitle">Your customer-facing chat page — ready to share</div>
            </div>
            <div className="bz-status bz-status--online">
              <div className="bz-status-dot" />
              Active
            </div>
          </div>

          {publicUrl ? (
            <div>
              <div className="bz-label" style={{ marginBottom: 8 }}>Your public URL</div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <code style={{
                  flex: 1, fontSize: 13, color: 'var(--accent-text)',
                  background: 'var(--accent-muted)', padding: '8px 12px',
                  borderRadius: 'var(--radius-md)', wordBreak: 'break-all'
                }}>
                  {publicUrl}
                </code>
                <button className="bz-btn bz-btn--secondary bz-btn--sm" onClick={() => navigator.clipboard.writeText(publicUrl)}>
                  Copy
                </button>
                <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="bz-btn bz-btn--primary bz-btn--sm">
                  Open
                </a>
              </div>
              <p className="bz-text-sm bz-text-secondary" style={{ marginTop: 10 }}>
                Share this link on Instagram, Telegram groups, or your website. Customers can chat, leave their info, and book appointments.
              </p>
            </div>
          ) : (
            <div className="bz-alert bz-alert--warning">Complete business setup to get your public link</div>
          )}
        </div>

        {/* Telegram */}
        <div className="bz-card">
          <div className="bz-card-header">
            <div>
              <div className="bz-card-title">Telegram Bot</div>
              <div className="bz-card-subtitle">Auto-reply to customer messages on Telegram</div>
            </div>
            <div className={`bz-status ${status?.telegram?.connected ? 'bz-status--online' : 'bz-status--offline'}`}>
              <div className="bz-status-dot" />
              {loading ? '…' : status?.telegram?.connected ? 'Connected' : 'Not connected'}
            </div>
          </div>

          {status?.telegram && <TelegramBot telegram={status.telegram} onChange={load} />}
        </div>

        {/* WhatsApp */}
        <div className="bz-card">
          <div className="bz-card-header">
            <div>
              <div className="bz-card-title">WhatsApp Business</div>
              <div className="bz-card-subtitle">Reply to WhatsApp messages automatically</div>
            </div>
            <div className={`bz-status ${status?.whatsapp?.connected ? 'bz-status--online' : 'bz-status--offline'}`}>
              <div className="bz-status-dot" />
              {loading ? '…' : status?.whatsapp?.connected ? 'Connected' : 'Not connected'}
            </div>
          </div>
          <div className="bz-alert bz-alert--info">
            Not available yet. BizAI cannot reply on WhatsApp.
          </div>
        </div>

        {/* AI Settings */}
        <div className="bz-card">
          <div className="bz-card-title" style={{ marginBottom: 4 }}>AI Settings</div>
          <div className="bz-card-subtitle" style={{ marginBottom: 16 }}>Powered by Google Gemini.</div>
          {!loading && (
            <div className={`bz-alert ${status?.ai?.enabled ? 'bz-alert--info' : 'bz-alert--warning'}`}>
              {status?.ai?.enabled
                ? `An API key is set. Replies use ${status.ai.model}.`
                : 'AI replies are off because no API key is set. Customers see a notice and can leave their contact details. To turn AI on, set LLM_API_KEY in backend/.env and restart the server.'}
            </div>
          )}
          {!loading && status?.ai?.enabled && status.ai.daily_budget && (
            <div className="bz-card-subtitle" style={{ marginTop: 12 }}>
              {`Used today: about $${status.ai.daily_budget.used_usd.toFixed(2)} of $${status.ai.daily_budget.limit_usd.toFixed(2)}. At the limit, AI replies pause until midnight and customers see a notice with your contact details. One visitor can use about ${status.ai.daily_budget.visitor_percent}% of it.`}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
