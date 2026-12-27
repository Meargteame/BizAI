import React, { useEffect, useState } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';

import { useAuth } from '../contexts/AuthContext';

export default function IntegrationsPage() {
  const { business } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await api.get('/integrations/status');
        if (data.success) setStatus(data.data);
      } catch {}
      setLoading(false);
    };
    load();
  }, []);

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

          <div className="bz-stack" style={{ gap: 12 }}>
            <div className="bz-alert bz-alert--info">
              {status?.telegram?.enabled
                ? 'The server is ready to receive Telegram messages. The webhook must still be registered with Telegram by hand.'
                : 'Not available yet. The server administrator needs to set CHANNEL_WEBHOOK_SECRET first.'}
            </div>
          </div>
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
