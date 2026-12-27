import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/layout/Layout';
import ActivityChart from '../components/ui/ActivityChart';
import { Avatar, BudgetMeter, Channel, Chips, CopyButton, Empty, ListState } from '../components/ui/parts';
import { useAuth } from '../contexts/AuthContext';
import { customerName, dayLabel, isOwnChat, localDate, needsReply, plural, shortTime } from '../lib/format';
import useLoad from '../lib/useLoad';
import { useWaiting } from '../lib/useWaiting';
import {
  AlertIcon, ArrowRightIcon, BotIcon, CalendarIcon, GlobeIcon, MessagesIcon, UsersIcon,
} from '../components/icons/Icons';

const RANGES = [['7', '7 days'], ['30', '30 days']];

/** The one thing most worth doing now, or nothing. */
function Notice({ waiting, followUps }) {
  const [text, to, action] = waiting > 0
    ? [<><strong>{plural(waiting, 'customer')}</strong> {waiting === 1 ? 'is' : 'are'} waiting for your reply.</>, '/conversations?show=waiting', 'Open inbox']
    : followUps > 0
      ? [<><strong>{plural(followUps, 'new lead')}</strong> {followUps === 1 ? 'has' : 'have'} not been contacted yet.</>, '/leads?status=new', 'See leads']
      : [];
  if (!to) return null;
  return (
    <div className="bz-notice">
      <div className="bz-notice-text"><AlertIcon size={16} /><span>{text}</span></div>
      <Link to={to} className="bz-link">{action} <ArrowRightIcon size={15} /></Link>
    </div>
  );
}

function Stat({ icon: Icon, label, value, note, change, to }) {
  return (
    <Link to={to} className="bz-card bz-stat">
      <div className="bz-stat-body">
        <div className="bz-stat-label"><span className="bz-stat-icon"><Icon size={14} /></span>{label}</div>
        <div className="bz-stat-value">{value ?? '—'}</div>
      </div>
      <div className="bz-stat-foot">
        <span className="bz-truncate">{note}</span>
        {change > 0 && <span className="bz-badge bz-badge--success">+{change}</span>}
        {change < 0 && <span className="bz-badge bz-badge--muted">−{-change}</span>}
      </div>
    </Link>
  );
}

function ReplyStatus({ conv }) {
  if (needsReply(conv)) return <span className="bz-badge bz-badge--warning">Needs reply</span>;
  const role = conv.last_message?.role;
  if (role === 'assistant') return <span className="bz-badge bz-badge--accent">AI replied</span>;
  if (role === 'owner') return <span className="bz-badge bz-badge--success">You replied</span>;
  return null;
}

function nextAppointmentNote(appointments) {
  if (!appointments) return ' ';
  const now = new Date().toLocaleTimeString('sv-SE', { timeZone: 'Africa/Addis_Ababa' });
  const next = appointments.find((a) => ['pending', 'confirmed'].includes(a.status) && (a.date > localDate() || (a.start_time || '24') >= now));
  if (!next) return 'Nothing booked next';
  const [relative, full] = dayLabel(next.date);
  return `Next: ${relative || full.replace(/ \d{4}$/, '')}${next.start_time ? `, ${next.start_time.slice(0, 5)}` : ''}`;
}

export default function DashboardPage() {
  const { business, user } = useAuth();
  const [range, setRange] = useState('7');
  const { data: stats } = useLoad('/analytics/dashboard');
  const daily = useLoad(`/analytics/daily?days=${range}`);
  const inbox = useLoad('/conversations');
  const { data: appointments } = useLoad(`/appointments?from=${localDate()}`);
  const { data: status } = useLoad('/integrations/status');
  const waiting = useWaiting();

  const cards = stats?.cards;
  const yesterday = daily.data?.at(-2);
  const quiet = daily.data?.every((d) => !d.conversations && !d.leads);
  const chats = inbox.data?.filter((c) => !isOwnChat(c));
  const publicUrl = business?.slug ? `${window.location.origin}/c/${business.slug}` : null;
  const change = (today, before) => (cards && yesterday ? today - before : 0);

  return (
    <Layout title="Dashboard" subtitle={`Welcome back, ${user?.name?.split(' ')[0]}`}>
      <Notice waiting={waiting} followUps={cards?.follow_ups} />

      <div className="bz-dash">
        <div className="bz-dash-main">
          <div className="bz-stats">
            <Stat
              icon={MessagesIcon} label="Chats today" to="/conversations" value={cards?.conversations}
              note={yesterday ? `${yesterday.conversations} yesterday` : ' '} change={change(cards?.conversations, yesterday?.conversations)}
            />
            <Stat
              icon={UsersIcon} label="New leads today" to="/leads" value={cards?.new_leads}
              note={yesterday ? `${yesterday.leads} yesterday` : ' '} change={change(cards?.new_leads, yesterday?.leads)}
            />
            <Stat icon={CalendarIcon} label="Upcoming bookings" to="/appointments" value={cards?.appointments} note={nextAppointmentNote(appointments)} />
          </div>

          <section className="bz-card bz-chart-card">
            <div className="bz-card-header" style={{ marginBottom: 10 }}>
              <h2 className="bz-card-title">Customer activity</h2>
              <Chips options={RANGES} value={range} onChange={setRange} label="Period" />
            </div>
            {!daily.data ? <ListState loading={daily.loading} onRetry={daily.reload} />
              : quiet ? <Empty title={`No chats or leads in the last ${daily.data.length} days`}>Share your chat page to get the first ones.</Empty>
                : <ActivityChart days={daily.data} stale={daily.loading} />}
          </section>
        </div>

        <section className="bz-card bz-card--glow">
          <div className="bz-card-header">
            <h2 className="bz-card-title">Your chat page</h2>
            {publicUrl && <CopyButton text={publicUrl} label="Copy link" />}
          </div>
          <a className="bz-pagecard" href={publicUrl} target="_blank" rel="noopener noreferrer" aria-label="Open your chat page">
            <div className="bz-pagecard-top"><BotIcon size={26} /><GlobeIcon size={18} /></div>
            <div className="bz-pagecard-url">{publicUrl?.replace(/^https?:\/\//, '')}</div>
            <div className="bz-pagecard-row">
              <div style={{ minWidth: 0 }}><small>Business</small><div className="bz-truncate">{business?.name}</div></div>
              <div style={{ flexShrink: 0 }}><small>AI replies</small>{status ? (status.ai.enabled ? 'On' : 'Off') : '—'}</div>
            </div>
          </a>
          <div className="bz-divider" />
          <h2 className="bz-card-title" style={{ marginBottom: 8 }}>AI budget</h2>
          {status?.ai.enabled && <BudgetMeter budget={status.ai.daily_budget} />}
          {status && !status.ai.enabled && <div className="bz-meter-note">AI replies are off, so nothing is being spent. <Link className="bz-link" to="/integrations">See why</Link></div>}
        </section>
      </div>

      <section className="bz-card">
        <div className="bz-card-header">
          <h2 className="bz-card-title">Recent conversations</h2>
          <Link to="/conversations" className="bz-link">View all <ArrowRightIcon size={15} /></Link>
        </div>
        {!chats ? <ListState loading={inbox.loading} onRetry={inbox.reload} />
          : chats.length === 0 ? (
            <Empty icon={MessagesIcon} title="No conversations yet">Send your chat page link to a customer, or connect Telegram under Integrations. Chats appear here.</Empty>
          ) : (
            <div className="bz-table-wrap">
              <table className="bz-table">
                <thead><tr><th>Customer</th><th>Last message</th><th>Channel</th><th>Time</th><th>Status</th></tr></thead>
                <tbody>
                  {chats.slice(0, 5).map((c) => (
                    <tr key={c.id}>
                      <td className="bz-cell-main">
                        <div className="bz-person">
                          <Avatar name={customerName(c)} small />
                          <Link className="bz-row-link" to={`/conversations?chat=${c.id}`}>{customerName(c)}</Link>
                        </div>
                      </td>
                      <td className="bz-cell-wide bz-text-secondary"><span className="bz-clip">{c.last_message?.content || c.title}</span></td>
                      <td className="bz-text-secondary"><Channel channel={c.channel} /></td>
                      <td className="bz-num bz-text-secondary">{shortTime(c.updated_at)}</td>
                      <td className="bz-cell-push"><ReplyStatus conv={c} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
    </Layout>
  );
}
