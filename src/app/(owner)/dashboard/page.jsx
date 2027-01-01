'use client';

import { useState } from 'react';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import ActivityChart from '@/components/ui/ActivityChart';
import { Avatar, Channel, Chips, CopyButton, Empty, ListState } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import { customerName, dayLabel, isOwnChat, localDate, needsReply, plural, shortTime } from '@/lib/format';
import useLoad from '@/lib/useLoad';
import { money } from '@/lib/orders';
import { useNewOrders, useWaiting } from '@/lib/useWaiting';
import {
  AlertIcon, ArrowRightIcon, CalendarIcon, CartIcon, GlobeIcon, MessagesIcon, SendIcon, UsersIcon,
} from '@/components/icons/Icons';

const RANGES = [['7', '7 days'], ['30', '30 days']];

/** The one thing most worth doing now, or nothing. */
function Notice({ newOrders, waiting, followUps }) {
  const [text, to, action] = newOrders > 0
    ? [<><strong>{plural(newOrders, 'new order')}</strong> {newOrders === 1 ? 'waits' : 'wait'} for your OK.</>, '/orders?show=new', 'See orders']
    : waiting > 0 ? [<><strong>{plural(waiting, 'customer')}</strong> {waiting === 1 ? 'is' : 'are'} waiting for your reply.</>, '/conversations?show=waiting', 'Open inbox']
    : followUps > 0
      ? [<><strong>{plural(followUps, 'new lead')}</strong> {followUps === 1 ? 'has' : 'have'} not been contacted yet.</>, '/leads?status=new', 'See leads']
      : [];
  if (!to) return null;
  return (
    <div className="bz-notice">
      <div className="bz-notice-text"><AlertIcon size={16} /><span>{text}</span></div>
      <Link href={to} className="bz-link">{action} <ArrowRightIcon size={15} /></Link>
    </div>
  );
}

/** Only when the AI cannot answer: what it costs is not the seller's business. */
function AiNotice({ ai }) {
  if (!ai) return null;
  const { used_usd: used, limit_usd: limit } = ai.daily_budget;
  // A call has to fit in what is left, so the AI stops a little before the limit
  const text = !ai.enabled ? 'The AI is off. Please answer your customers yourself.'
    : used >= limit * 0.95 ? 'The AI has reached its limit for today and may not answer until midnight. Please answer your customers yourself.' : null;
  return text && <div className="bz-notice" role="status"><div className="bz-notice-text"><AlertIcon size={16} /><span>{text}</span></div></div>;
}

/** Without alerts the owner hears of an order only while this page is open. */
function AlertsNotice({ telegram }) {
  if (!telegram || telegram.alerts || !(telegram.shared_bot || telegram.connected)) return null;
  return (
    <div className="bz-notice" role="status">
      <div className="bz-notice-text"><AlertIcon size={16} /><span>Alerts are off: your phone stays quiet when a customer orders.</span></div>
      <Link href="/integrations" className="bz-link">Turn them on <ArrowRightIcon size={15} /></Link>
    </div>
  );
}

function ShareLink({ icon: Icon, title, url, children }) {
  return (
    <div className="bz-share-link">
      <span className="bz-connect-icon" aria-hidden="true"><Icon size={18} /></span>
      <div className="bz-connect-text">
        <h3>{title}</h3>
        {url ? <a className="bz-share-url" href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\//, '')}</a> : <span className="bz-text-secondary">Customers write to it, and the AI answers</span>}
      </div>
      {url ? <CopyButton text={url} /> : children}
    </div>
  );
}

/** `telegram` is undefined until it is loaded; the row is there already, so that the page does not jump. */
function ShareShop({ telegram, chatUrl }) {
  return (
    <section className="bz-card bz-share">
      <h2 className="bz-card-title">Share your shop</h2>
      <div className="bz-share-links">
        <ShareLink icon={SendIcon} title="Telegram bot" url={telegram?.connected ? `https://t.me/${telegram.bot_username}` : null}>
          {telegram && <Link href="/integrations" className="bz-btn bz-btn--primary bz-btn--sm">{telegram.needs_reconnect ? 'Connect again' : 'Create my bot'}</Link>}
        </ShareLink>
        <ShareLink icon={GlobeIcon} title="Shop page" url={chatUrl} />
      </div>
    </section>
  );
}

function Stat({ icon: Icon, label, value, note, change, to }) {
  return (
    <Link href={to} className="bz-card bz-stat">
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
  const newOrders = useNewOrders();

  const cards = stats?.cards;
  const yesterday = daily.data?.at(-2);
  const quiet = daily.data?.every((d) => !d.conversations && !d.leads);
  const chats = inbox.data?.filter((c) => !isOwnChat(c));
  const publicUrl = business?.slug ? `${window.location.origin}/shop/${business.slug}` : null;
  const change = (today, before) => (cards && yesterday ? today - before : 0);

  return (
    <Layout title="Dashboard" subtitle={`Welcome back, ${user?.name?.split(' ')[0]}`}>
      <AiNotice ai={status?.ai} />
      {user?.role !== 'helper' && <AlertsNotice telegram={status?.telegram} />}
      <Notice newOrders={newOrders} waiting={waiting} followUps={cards?.follow_ups} />

      <div className="bz-dash">
        <div className="bz-stats">
          <Stat
            icon={CartIcon} label="Sales, 7 days" to="/orders" value={cards && money(cards.sales.total, cards.sales.currency)}
            note={cards ? plural(cards.sales.count, 'confirmed order') : ' '}
          />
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

        {publicUrl && <ShareShop telegram={status?.telegram} chatUrl={publicUrl} />}

        <section className="bz-card bz-chart-card">
          <div className="bz-card-header" style={{ marginBottom: 10 }}>
            <h2 className="bz-card-title">Customer activity</h2>
            <Chips options={RANGES} value={range} onChange={setRange} label="Period" />
          </div>
          {!daily.data ? <ListState loading={daily.loading} onRetry={daily.reload} />
            : quiet ? <Empty title={`No chats or leads in the last ${daily.data.length} days`}>Share your shop to get the first ones.</Empty>
              : <ActivityChart days={daily.data} stale={daily.loading} />}
        </section>
      </div>

      <section className="bz-card">
        <div className="bz-card-header">
          <h2 className="bz-card-title">Recent conversations</h2>
          <Link href="/conversations" className="bz-link">View all <ArrowRightIcon size={15} /></Link>
        </div>
        {!chats ? <ListState loading={inbox.loading} onRetry={inbox.reload} />
          : chats.length === 0 ? (
            <Empty icon={MessagesIcon} title="No conversations yet">Share your shop with customers. Their chats appear here.</Empty>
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
                          <Link className="bz-row-link" href={`/conversations?chat=${c.id}`}>{customerName(c)}</Link>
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
