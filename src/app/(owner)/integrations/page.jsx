'use client';

import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import { BudgetMeter, CopyButton, ListState } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import useLoad from '@/lib/useLoad';
import usePolling from '@/lib/usePolling';
import { Alerts, OwnAccounts } from './OwnTelegram';

function TelegramBot({ telegram, privacyUrl, onChange }) {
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
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      {telegram.bot_username && (
        <div className="bz-row" style={{ gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span className="bz-text-secondary" style={{ flex: '1 1 220px' }}>
            {telegram.needs_reconnect
              ? `@${telegram.bot_username} has to be connected again. Paste its token below.`
              : <>Customers can write to <a className="bz-link" href={`https://t.me/${telegram.bot_username}`} target="_blank" rel="noopener noreferrer">@{telegram.bot_username}</a>. Their chats appear under Conversations.</>}
          </span>
          <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={disconnect}>Disconnect</button>
        </div>
      )}
      {(!telegram.bot_username || telegram.needs_reconnect) && (telegram.can_connect ? (
        <form className="bz-stack" style={{ gap: 10 }} onSubmit={connect}>
          <div className="bz-text-secondary">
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
      {telegram.bot_username && privacyUrl && (
        <div className="bz-stack" style={{ gap: 8 }}>
          <p className="bz-text-secondary">Telegram wants every bot to have a privacy policy. In @BotFather, open the settings of your bot and set its privacy policy to this address:</p>
          <div className="bz-copyline">
            <code>{privacyUrl}</code>
            <CopyButton text={privacyUrl} />
          </div>
        </div>
      )}
    </div>
  );
}

function WhatsApp({ whatsapp }) {
  if (whatsapp.linked) {
    return (
      <p className="bz-text-secondary">
        {whatsapp.number ? <>Customers can write to <a className="bz-link" href={`https://wa.me/${whatsapp.number.slice(1)}`} target="_blank" rel="noopener noreferrer">{whatsapp.number}</a>.</> : 'Customers can write to your WhatsApp number.'} Their chats appear under Conversations.
        {whatsapp.can_reply ? ' WhatsApp allows replies only within 24 hours of the customer\'s last message.' : ' Sellumi.ai cannot reply there yet. The server administrator needs to set WHATSAPP_ACCESS_TOKEN.'}
      </p>
    );
  }
  return (
    <p className="bz-text-secondary">
      You need a phone number for your shop that is not used in a WhatsApp app. We register it with WhatsApp for you.
      {whatsapp.contact ? <> To start, write to <a className="bz-link" href={`mailto:${whatsapp.contact}`}>{whatsapp.contact}</a>.</> : ' To start, ask the person who runs Sellumi.ai for you.'}
    </p>
  );
}

function Section({ title, subtitle, badge, glow, children }) {
  return (
    <section className={`bz-card${glow ? ' bz-card--glow' : ''}`}>
      <div className="bz-card-header" style={{ alignItems: 'flex-start' }}>
        <div>
          <h2 className="bz-card-title">{title}</h2>
          <div className="bz-card-subtitle">{subtitle}</div>
        </div>
        {badge && <span className={`bz-badge bz-badge--${badge[0]}`}>{badge[1]}</span>}
      </div>
      {children}
    </section>
  );
}

export default function IntegrationsPage() {
  const { business } = useAuth();
  const { data: status, loading, reload } = useLoad('/integrations/status');
  const widget = status?.web_widget;
  const privacyUrl = widget && `${new URL(widget.portal_url).origin}/privacy`;
  const publicUrl = business?.slug ? `${window.location.origin}/c/${business.slug}` : null;
  // Alerts and accounts are switched on in Telegram, so their state changes while this page is open.
  usePolling(async () => { if (status?.telegram.connected) await reload(); }, 8000);
  const connected = (yes) => (yes ? ['success', 'Connected'] : ['muted', 'Not connected']);

  return (
    <Layout title="Integrations" subtitle="Where customers can reach you">
      {!status ? <ListState loading={loading} onRetry={reload} /> : (
        <div className="bz-integrations">
          <div className="bz-stack">
            <Section glow title="Chat page" subtitle="A page where customers chat with your AI" badge={['success', 'Active']}>
              <div className="bz-copyline">
                <code>{publicUrl}</code>
                <CopyButton text={publicUrl} />
              </div>
              <p className="bz-text-secondary" style={{ margin: '12px 0 16px' }}>
                Share this link on Instagram, in Telegram groups or on your website. Customers can ask questions, leave their contact details and book appointments.
              </p>
              <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="bz-btn bz-btn--secondary bz-btn--sm">Open chat page</a>
              {widget && (
                <>
                  <p className="bz-text-secondary" style={{ margin: '20px 0 12px' }}>
                    Do you have your own website? Paste this code just before &lt;/body&gt;, or send it to the person who made the website. A chat button then appears on it.
                  </p>
                  <div className="bz-copyline">
                    <code>{widget.embed_code}</code>
                    <CopyButton text={widget.embed_code} />
                  </div>
                </>
              )}
            </Section>

            <Section title="Telegram bot" subtitle="Answers customers who write to you on Telegram" badge={connected(status.telegram.connected)}>
              <TelegramBot telegram={status.telegram} privacyUrl={privacyUrl} onChange={reload} />
            </Section>

            {status.telegram.connected && (
              <Section title="Your own Telegram account" subtitle="Answers customers who write to you personally" badge={connected(status.telegram.accounts.some((a) => a.approved && a.enabled))}>
                <OwnAccounts telegram={status.telegram} draftsOnly={business.ai_draft_channels?.includes('telegram_business')} onChange={reload} />
              </Section>
            )}
          </div>

          <div className="bz-stack">
            {status.telegram.connected && (
              <Section title="Alerts on your phone" subtitle="In Telegram, from your bot" badge={status.telegram.alerts ? ['success', 'On'] : ['muted', 'Off']}>
                <Alerts on={status.telegram.alerts} onChange={reload} />
              </Section>
            )}

            <Section title="AI replies" subtitle="Powered by Google Gemini" badge={status.ai.enabled ? ['success', 'On'] : ['warning', 'Off']}>
              {status.ai.enabled ? (
                <>
                  <BudgetMeter budget={status.ai.daily_budget} />
                  <p className="bz-text-sm bz-text-secondary" style={{ marginTop: 12 }}>
                    At the limit, AI replies pause until midnight and customers see a notice with your contact details. One visitor can use about {status.ai.daily_budget.visitor_percent}% of it. Replies use {status.ai.model}.
                  </p>
                </>
              ) : (
                <div className="bz-alert bz-alert--warning">
                  No API key is set. Customers see a notice and can leave their contact details. To turn AI on, set LLM_API_KEY in the server's .env file and restart it.
                </div>
              )}
            </Section>

            <Section title="WhatsApp" subtitle="Optional. Answers customers who write to your shop's number" badge={connected(status.whatsapp.linked && status.whatsapp.can_reply)}>
              <WhatsApp whatsapp={status.whatsapp} />
            </Section>
          </div>
        </div>
      )}
    </Layout>
  );
}
