import React, { useEffect, useState } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { ZapIcon, GlobeIcon, SparklesIcon } from '../components/icons/Icons';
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
            <div className="bz-form-group">
              <label className="bz-label">Bot Token</label>
              <input className="bz-input" placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11" readOnly={!status?.telegram?.connected === false} />
              <div className="bz-hint">Get this from @BotFather on Telegram. Set it in your backend .env file as TELEGRAM_BOT_TOKEN</div>
            </div>
            <div className="bz-alert bz-alert--info">
              Set TELEGRAM_BOT_TOKEN in your .env file and restart the backend. The webhook is auto-registered at /api/integrations/telegram/webhook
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
            Configure WHATSAPP_TOKEN and WHATSAPP_PHONE_ID in your .env file. Webhook URL: /api/integrations/whatsapp/webhook
          </div>
        </div>

        {/* AI Settings */}
        <div className="bz-card">
          <div className="bz-card-title" style={{ marginBottom: 4 }}>AI Settings</div>
          <div className="bz-card-subtitle" style={{ marginBottom: 16 }}>Powered by Google Gemini. Set your API key for full AI capability.</div>
          <div className="bz-form-group">
            <label className="bz-label">Gemini API Key</label>
            <input className="bz-input" type="password" placeholder="Set as GEMINI_API_KEY in backend .env" readOnly />
            <div className="bz-hint">Without an API key, the AI uses built-in fallback responses. Add your key in backend/.env as GEMINI_API_KEY</div>
          </div>
          <div className="bz-alert bz-alert--success" style={{ marginTop: 12 }}>
            <SparklesIcon size={14} /> AI fallback is active — the assistant works even without a Gemini key, with built-in Amharic support.
          </div>
        </div>
      </div>
    </Layout>
  );
}
