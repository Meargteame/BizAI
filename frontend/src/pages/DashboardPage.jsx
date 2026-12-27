import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import { useAuth } from '../contexts/AuthContext';
import api from '../lib/api';
import { MessagesIcon, UsersIcon, CalendarIcon, SparklesIcon, GlobeIcon } from '../components/icons/Icons';

const CHANNEL_LABEL = { telegram: 'Telegram', whatsapp: 'WhatsApp', web: 'Web Widget', ai_assistant: 'AI Chat' };
const CHANNEL_COLOR = { telegram: 'info', whatsapp: 'success', web: 'accent', ai_assistant: 'muted' };

function MetricCard({ icon: Icon, label, value, color, loading }) {
  return (
    <div className="bz-metric-card">
      <div className="bz-metric-top">
        <div className={`bz-metric-icon bz-metric-icon--${color}`}><Icon size={18} /></div>
      </div>
      {loading ? (
        <div className="bz-spinner" style={{ margin: '8px 0' }} />
      ) : (
        <div className="bz-metric-value">{value ?? '—'}</div>
      )}
      <div className="bz-metric-label">{label}</div>
    </div>
  );
}

export default function DashboardPage() {
  const { business, user } = useAuth();
  const [stats, setStats] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [statsRes, convRes] = await Promise.all([
          api.get('/analytics/dashboard'),
          api.get('/conversations'),
        ]);
        if (statsRes.data.success) setStats(statsRes.data.data);
        if (convRes.data.success) {
          const all = Array.isArray(convRes.data.data) ? convRes.data.data : [];
          setConversations(all.slice(0, 5));
        }
      } catch {}
      setLoading(false);
    };
    load();
  }, []);

  const publicUrl = business?.slug ? `${window.location.origin}/c/${business.slug}` : null;

  return (
    <Layout title="Dashboard" subtitle={business?.name}>
      {/* Welcome banner */}
      <div className="bz-banner">
        <div className="bz-banner-left">
          <SparklesIcon size={16} color="var(--accent-text)" />
          <div>
            <div className="bz-banner-text">Welcome back, {user?.name?.split(' ')[0]} 👋</div>
            {business && (
              <div className="bz-banner-sub">
                {business.name} · AI assistant is active
              </div>
            )}
          </div>
        </div>
        {publicUrl && (
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="bz-btn bz-btn--secondary bz-btn--sm"
            style={{ gap: 6 }}
          >
            <GlobeIcon size={13} />
            View public page
          </a>
        )}
      </div>

      {/* Metrics */}
      <div className="bz-metrics-grid" style={{ marginBottom: 24 }}>
        <MetricCard icon={MessagesIcon} label="Conversations today" value={stats?.cards?.conversations} color="blue" loading={loading} />
        <MetricCard icon={UsersIcon} label="New leads today" value={stats?.cards?.new_leads} color="green" loading={loading} />
        <MetricCard icon={CalendarIcon} label="Upcoming appointments" value={stats?.cards?.appointments} color="amber" loading={loading} />
        <MetricCard icon={SparklesIcon} label="Leads needing follow-up" value={stats?.cards?.follow_ups} color="violet" loading={loading} />
      </div>

      {/* Recent conversations */}
      <div className="bz-card bz-card--flush">
        <div className="bz-card-header" style={{ padding: '16px 20px 0' }}>
          <div>
            <div className="bz-card-title">Recent Conversations</div>
            <div className="bz-card-subtitle">Latest customer interactions</div>
          </div>
          <Link to="/conversations" className="bz-btn bz-btn--ghost bz-btn--sm">View all</Link>
        </div>

        {loading ? (
          <div className="bz-empty">
            <div className="bz-spinner bz-spinner--lg" />
          </div>
        ) : conversations.length === 0 ? (
          <div className="bz-empty">
            <div className="bz-empty-icon"><MessagesIcon size={24} /></div>
            <div className="bz-empty-title">No conversations yet</div>
            <div className="bz-empty-desc">
              When customers chat via your public page, Telegram, or WhatsApp, conversations appear here.
            </div>
            {publicUrl && (
              <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="bz-btn bz-btn--primary bz-btn--sm" style={{ marginTop: 8 }}>
                Share your page
              </a>
            )}
          </div>
        ) : (
          <div className="bz-table-wrap">
            <table className="bz-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Channel</th>
                  <th>Last message</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {conversations.map(c => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.customer_name || c.title || 'Customer'}</td>
                    <td>
                      <span className={`bz-badge bz-badge--${CHANNEL_COLOR[c.channel] || 'muted'}`}>
                        {CHANNEL_LABEL[c.channel] || c.channel}
                      </span>
                    </td>
                    <td className="bz-truncate" style={{ maxWidth: 300 }}>
                      <span className="bz-text-secondary">
                        {(c.last_message?.content || c.title || '—').slice(0, 70)}
                      </span>
                    </td>
                    <td className="bz-text-muted bz-text-xs">
                      {c.updated_at ? new Date(c.updated_at).toLocaleDateString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick links */}
      <div className="bz-grid-2" style={{ marginTop: 20 }}>
        <div className="bz-card">
          <div className="bz-card-title" style={{ marginBottom: 8 }}>AI Co-Pilot</div>
          <p className="bz-text-secondary bz-text-sm" style={{ marginBottom: 16 }}>
            Chat with your AI assistant grounded in your business data. Ask about sales, leads, follow-ups, or get promo ideas.
          </p>
          <Link to="/ai" className="bz-btn bz-btn--primary bz-btn--sm">
            <SparklesIcon size={14} /> Open AI Chat
          </Link>
        </div>

        <div className="bz-card">
          <div className="bz-card-title" style={{ marginBottom: 8 }}>Public Chatbot Link</div>
          <p className="bz-text-secondary bz-text-sm" style={{ marginBottom: 16 }}>
            Share this link with customers. They can chat with your AI, capture leads, and book appointments.
          </p>
          {publicUrl ? (
            <div>
              <code style={{ fontSize: 12, color: 'var(--accent-text)', background: 'var(--accent-muted)', padding: '4px 8px', borderRadius: 4, display: 'block', marginBottom: 10, wordBreak: 'break-all' }}>
                {publicUrl}
              </code>
              <button
                className="bz-btn bz-btn--secondary bz-btn--sm"
                onClick={() => { navigator.clipboard.writeText(publicUrl); }}
              >
                Copy link
              </button>
            </div>
          ) : (
            <span className="bz-text-muted bz-text-sm">Set up your business to get a link</span>
          )}
        </div>
      </div>
    </Layout>
  );
}
