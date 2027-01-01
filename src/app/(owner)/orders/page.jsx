'use client';

import { useState } from 'react';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import { CartIcon, DownloadIcon } from '@/components/icons/Icons';
import { Chips, Empty, ListState, SearchBox } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import { channelLabel, shortTime } from '@/lib/format';
import { isDone, money, StatusBadge } from '@/lib/orders';
import useLoad from '@/lib/useLoad';
import usePolling from '@/lib/usePolling';
import useQuery from '@/lib/useQuery';
import { refreshWaiting } from '@/lib/useWaiting';
import OrderModal from './OrderModal';
import download from '@/lib/download';
import { localDate } from '@/lib/format';

const VIEWS = {
  open: (o) => o.status !== 'new' && !isDone(o),
  new: (o) => o.status === 'new',
  done: isDone,
  all: () => true,
};
const LABELS = { all: 'All', new: 'To confirm', open: 'In progress', done: 'Done' };

const itemsText = (order) => order.items.map((i) => `${i.quantity} × ${i.name}${i.option ? ` (${i.option})` : ''}`).join(', ');

export default function OrdersPage() {
  const { business, user } = useAuth();
  const [error, setError] = useState('');
  const { data, loading, reload, setData } = useLoad('/orders');
  const [params, change] = useQuery();
  const [search, setSearch] = useState('');
  const show = VIEWS[params.get('show')] ? params.get('show') : 'all';
  const orders = data || [];
  const opened = orders.find((o) => o.id === params.get('order'));

  usePolling(async () => { if (data) await reload(); }, 15000);

  const changed = (order) => {
    if (order) setData((list) => list.map((o) => (o.id === order.id ? { ...o, ...order } : o)));
    reload();
    refreshWaiting();
  };

  const word = search.trim().toLowerCase();
  const visible = orders.filter(VIEWS[show])
    .filter((o) => !word || [`#${o.number}`, o.customer_name, o.phone, o.address, itemsText(o)].some((t) => t?.toLowerCase().includes(word)));

  const save = async () => {
    setError('');
    try {
      await download('/orders/export', `orders-${localDate()}.csv`);
    } catch {
      setError('The file could not be made. Please try again.');
    }
  };

  return (
    <Layout
      title="Orders"
      actions={user?.role !== 'helper' && orders.length > 0 && <button type="button" className="bz-btn bz-btn--secondary" aria-label="Download spreadsheet" title="Download spreadsheet" onClick={save}><DownloadIcon size={15} /> <span className="bz-hide-phone">Spreadsheet</span></button>}
    >
      {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}
      {orders.length > 0 && (
        <div className="bz-toolbar">
          <Chips options={Object.keys(LABELS).map((id) => [id, `${LABELS[id]} · ${orders.filter(VIEWS[id]).length}`])} value={show} onChange={(id) => change({ show: id === 'all' ? null : id }, { replace: true })} label="Show" />
          <SearchBox value={search} onChange={setSearch} placeholder="Search orders" />
        </div>
      )}

      {!data ? <ListState loading={loading} onRetry={reload} /> : visible.length === 0 ? (
        <div className="bz-card">
          <Empty icon={CartIcon} title={orders.length === 0 ? 'No orders yet' : 'No orders here'}>
            {orders.length > 0 ? null : business?.takes_orders === false
              ? <>Taking orders is switched off. You can switch it on in <Link className="bz-link" href="/settings">Settings</Link>.</>
              : 'When a customer orders in a chat or in your shop window, you confirm it here or in Telegram.'}
          </Empty>
        </div>
      ) : (
        <div className="bz-table-wrap">
          <table className="bz-table">
            <thead><tr><th>Order</th><th>Customer</th><th>Products</th><th>Total</th><th>From</th><th>Time</th><th>Status</th></tr></thead>
            <tbody>
              {visible.map((o) => (
                <tr key={o.id}>
                  <td className="bz-cell-main">
                    <Link className="bz-row-link" href={`?${new URLSearchParams({ ...(show !== 'all' && { show }), order: o.id })}`} scroll={false} onClick={(e) => { e.preventDefault(); change({ order: o.id }); }}>#{o.number}</Link>
                  </td>
                  <td className="bz-cell-main">{o.customer_name || o.phone || 'Customer'}</td>
                  <td className="bz-cell-wide bz-text-secondary"><span className="bz-clip">{itemsText(o)}</span></td>
                  <td className="bz-num" style={{ fontWeight: 600 }}>{o.total === null ? '—' : money(o.total, o.currency)}</td>
                  <td className="bz-text-secondary">{channelLabel(o.channel)}</td>
                  <td className="bz-num bz-text-secondary">{shortTime(o.created_at)}</td>
                  <td className="bz-cell-push"><span className="bz-row"><StatusBadge order={o} />{o.paid_at && <span className="bz-badge bz-badge--success">Paid</span>}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {opened && <OrderModal key={opened.id} order={opened} onChanged={changed} onClose={() => change({ order: null })} />}
    </Layout>
  );
}
