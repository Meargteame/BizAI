'use client';

import { useState } from 'react';
import { Chips, Empty, Field, ListState, Modal, SearchBox } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import { plural, shortTime } from '@/lib/format';
import { money } from '@/lib/orders';
import useLoad from '@/lib/useLoad';
import useQuery from '@/lib/useQuery';
import AdminShell from './AdminShell';

const day = (date) => new Date(date).toLocaleDateString('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium' });
const usd = (value) => `$${Number(value).toFixed(2)}`;

/** [label, color] */
function stateOf(shop) {
  if (shop.plan.problem === 'paused') return ['Paused', 'danger'];
  if (shop.plan.problem === 'unpaid') return ['Not paid', 'danger'];
  if (!shop.onboarding_completed) return ['Setting up', 'muted'];
  if (!shop.ai_enabled) return ['AI off', 'warning'];
  if (!shop.plan.until) return shop.chats ? ['Active', 'success'] : ['Quiet', 'muted'];
  return shop.plan.is_trial ? ['Trial', 'info'] : ['Paid', 'success'];
}

const Fact = ({ name, children }) => <div className="bz-row--between" style={{ padding: '5px 0', gap: 16 }}><span className="bz-text-secondary">{name}</span><span style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{children}</span></div>;

/** What is known about one shop, and what can be done with it. */
function Shop({ shop, defaultLimit, hasBilling, onSave, onClose }) {
  const [reason, setReason] = useState(shop.pause_reason || '');
  const [limit, setLimit] = useState(shop.ai_daily_limit_usd ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isPaused = !!shop.paused_at;
  const change = async (body) => {
    setBusy(true);
    setError('');
    try {
      await onSave(body);
    } catch (err) {
      setError(err.response?.data?.error || 'This could not be saved. Please try again.');
    }
    setBusy(false);
  };
  return (
    <Modal title={shop.name} onClose={onClose}>
      <div className="bz-modal-body">
        <div>
          <Fact name="Owner">{shop.owner_name}{shop.owner_email && <>, <a className="bz-link" href={`mailto:${shop.owner_email}`}>{shop.owner_email}</a></>}</Fact>
          {shop.phone && <Fact name="Phone"><a className="bz-link" href={`tel:${shop.phone.replace(/\s/g, '')}`}>{shop.phone}</a></Fact>}
          <Fact name="Since">{day(shop.created_at)}</Fact>
          <Fact name="Page"><a className="bz-link" href={`/shop/${shop.slug}`} target="_blank" rel="noopener noreferrer">{shop.slug}</a></Fact>
          <Fact name="Telegram">{[shop.bot && `bot ${shop.bot}`, shop.accounts > 0 && plural(shop.accounts, 'account')].filter(Boolean).join(', ') || 'Not connected'}</Fact>
          <Fact name="Products">{shop.products}</Fact>
          <Fact name="AI cost, 7 days">{usd(shop.ai_cost)}</Fact>
          {shop.plan.until && <Fact name={shop.plan.is_trial ? 'Trial until' : 'Paid until'}>{day(shop.plan.until)}</Fact>}
        </div>
        {hasBilling && <div><button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => window.confirm(`Give ${shop.name} one more month?`) && change({ add_months: 1 })}>Add a month</button></div>}
        <form className="bz-row" style={{ gap: 10, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); change({ ai_daily_limit_usd: limit === '' ? null : Number(limit) }); }}>
          <div style={{ flex: 1 }}><Field label="AI limit a day, in USD"><input className="bz-input" type="number" min="0" max="1000" step="0.01" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder={`${defaultLimit} (like everybody)`} /></Field></div>
          <button type="submit" className="bz-btn bz-btn--secondary" disabled={busy}>Save</button>
        </form>
        {!isPaused && <Field label="Why pause it? The owner sees this."><input className="bz-input" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        {error && <div className="bz-error-box" role="alert">{error}</div>}
      </div>
      <div className="bz-modal-footer">
        <button type="button" className={`bz-btn bz-btn--${isPaused ? 'primary' : 'secondary bz-btn--delete'}`} disabled={busy} onClick={() => (isPaused || window.confirm(`Pause ${shop.name}? The AI stops, and customers cannot open its pages.`)) && change({ paused: !isPaused, reason })}>
          {isPaused ? 'Let it go on' : 'Pause this shop'}
        </button>
      </div>
    </Modal>
  );
}

/** Something that waits for the people who run Sellumi.ai. */
const Todo = ({ title, detail, children }) => (
  <div className="bz-card bz-row--between" style={{ gap: 16, flexWrap: 'wrap' }}>
    <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontWeight: 600 }}>{title}</div><div className="bz-text-secondary" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{detail}</div></div>
    <div className="bz-row" style={{ gap: 8 }}>{children}</div>
  </div>
);

export default function AdminPage() {
  const { user } = useAuth();
  const { data, loading, reload } = useLoad('/admin');
  const [params] = useQuery();
  const view = ['payments', 'messages'].includes(params.get('view')) ? params.get('view') : 'shops';
  const [show, setShow] = useState('all');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!user.is_admin) return <div className="bz-content"><div className="bz-card"><Empty title="There is no such page" /></div></div>;
  if (!data) return <AdminShell view={view}><ListState loading={loading} onRetry={reload} /></AdminShell>;

  const { shops, payments, feedback, billing } = data;
  const act = async (url, body) => {
    setBusy(true);
    setError('');
    try {
      await api.put(url, body);
    } catch (err) {
      setError(err.response?.data?.error || 'This could not be saved. Please try again.');
    }
    await reload();
    setBusy(false);
  };
  const filters = [
    ['all', 'All', () => true], ['active', 'Active this week', (s) => s.chats > 0], ['setup', 'Setting up', (s) => !s.onboarding_completed],
    ['problem', 'Stopped', (s) => !!s.plan.problem],
  ];
  const word = search.trim().toLowerCase();
  const visible = shops.filter(filters.find(([id]) => id === show)[2])
    .filter((s) => !word || [s.name, s.slug, s.owner_name, s.owner_email, s.phone].some((t) => t?.toLowerCase().includes(word)));
  const open = shops.find((s) => s.id === openId);

  return (
    <AdminShell view={view} counts={{ payments: payments.length, messages: feedback.length }}>
      {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
      {view === 'payments' && (
        <div className="bz-stack">
          {payments.length === 0 && <div className="bz-card"><Empty title="No payments are waiting" /></div>}
          {payments.map((p) => (
            <Todo key={p.id} title={`${p.shop} says it has paid ${money(p.amount, 'ETB')}`} detail={`${plural(p.months, 'month')}. Payment: ${p.reference}`}>
              <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" disabled={busy} onClick={() => act(`/admin/payments/${p.id}`, { confirmed: true })}>It is there</button>
              <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={() => window.confirm('Tell the shop that the payment was not found?') && act(`/admin/payments/${p.id}`, { confirmed: false })}>Not found</button>
            </Todo>
          ))}
        </div>
      )}
      {view === 'messages' && (
        <div className="bz-stack">
          {feedback.length === 0 && <div className="bz-card"><Empty title="No messages are waiting" /></div>}
          {feedback.map((f) => (
            <Todo key={f.id} title={`${f.person || 'Someone'} from ${f.shop}, ${shortTime(f.created_at)}`} detail={f.text}>
              {f.email && <a className="bz-btn bz-btn--secondary bz-btn--sm" href={`mailto:${f.email}`}>Answer</a>}
              <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={() => act(`/admin/feedback/${f.id}`, {})}>Done</button>
            </Todo>
          ))}
        </div>
      )}
      {view === 'shops' && (<>
      <div className="bz-toolbar">
        <Chips options={filters.map(([id, label, test]) => [id, `${label} · ${shops.filter(test).length}`])} value={show} onChange={setShow} label="Show" />
        <SearchBox value={search} onChange={setSearch} placeholder="Search shops" />
      </div>
      {visible.length === 0 ? <div className="bz-card"><Empty title="No shops here" /></div> : (
        <div className="bz-table-wrap">
          <table className="bz-table">
            <thead><tr><th>Shop</th><th>Chats, 7 days</th><th>Orders</th><th>Sales</th><th>Last message</th><th>Status</th><th><span className="bz-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {visible.map((s) => {
                const [label, color] = stateOf(s);
                return (
                  <tr key={s.id}>
                    <td className="bz-cell-main"><div>{s.name}</div><div className="bz-text-sm bz-text-secondary" style={{ fontWeight: 400 }}>{s.owner_name}</div></td>
                    <td className="bz-num">{s.chats}<span className="bz-only-phone"> {s.chats === 1 ? 'chat' : 'chats'}</span></td>
                    <td className="bz-num">{s.orders}<span className="bz-only-phone"> {s.orders === 1 ? 'order' : 'orders'}</span></td>
                    <td className="bz-num">{money(s.sales, 'ETB')}</td>
                    <td className="bz-num bz-text-secondary">{s.last_message_at ? shortTime(s.last_message_at) : 'Never'}</td>
                    <td><span className={`bz-badge bz-badge--${color}`}>{label}</span></td>
                    <td className="bz-cell-actions"><button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" aria-label={`Open ${s.name}`} onClick={() => setOpenId(s.id)}>Open</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </>)}
      {open && (
        <Shop
          key={open.id} shop={open} defaultLimit={data.ai_daily_limit_usd} hasBilling={!!billing} onClose={() => setOpenId(null)}
          onSave={async (body) => { await api.put(`/admin/shops/${open.id}`, body); await reload(); setOpenId(null); }}
        />
      )}
    </AdminShell>
  );
}
