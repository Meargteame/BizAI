import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import Link from 'next/link';
import { Field, Modal } from '@/components/ui/parts';
import api from '@/lib/api';
import { fullTime } from '@/lib/format';
import { can, money, StatusBadge } from '@/lib/orders';
import Attachment from '../conversations/Attachment';

/** What the seller can correct before confirming. */
function EditForm({ order, onSaved, onCancel }) {
  const [items, setItems] = useState(order.items.map(({ id, name, option, quantity, price }) => ({ id, name, option, quantity: String(quantity), price: price ?? '' })));
  const [form, setForm] = useState({ delivery_fee: Number(order.delivery_fee) || '', phone: order.phone || '', address: order.address || '', note: order.note || '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const field = (key) => ({ value: form[key], onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });
  const setItem = (id, change) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...change } : i)));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { data } = await api.put(`/orders/${order.id}`, { ...form, delivery_fee: form.delivery_fee || 0, items: items.map(({ id, quantity, price }) => ({ id, quantity: Number(quantity), price })) });
      onSaved(data.data);
    } catch (err) {
      setError(err.response?.data?.error || 'The order could not be saved. Please try again.');
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save}>
      <div className="bz-modal-body">
        {items.map((i) => (
          <div key={i.id} className="bz-order-edit">
            <span>{i.name}{i.option && ` (${i.option})`}</span>
            <Field label="How many"><input className="bz-input" type="number" min="0" max="999" required value={i.quantity} onChange={(e) => setItem(i.id, { quantity: e.target.value })} /></Field>
            <Field label="Price of one"><input className="bz-input" type="number" min="0" step="0.01" value={i.price} onChange={(e) => setItem(i.id, { price: e.target.value })} /></Field>
          </div>
        ))}
        <p className="bz-text-sm bz-text-secondary">Write 0 to take a product out.</p>
        <div className="bz-grid-2">
          <Field label="Delivery price"><input className="bz-input" type="number" min="0" step="0.01" placeholder="0" {...field('delivery_fee')} /></Field>
          <Field label="Phone"><input className="bz-input" type="tel" maxLength={50} {...field('phone')} /></Field>
        </div>
        <Field label="Address"><input className="bz-input" maxLength={500} {...field('address')} /></Field>
        <Field label="Note"><textarea className="bz-textarea" rows={2} maxLength={1000} {...field('note')} /></Field>
        {error && <div className="bz-error-box" role="alert">{error}</div>}
      </div>
      <div className="bz-modal-footer">
        <button type="button" className="bz-btn bz-btn--ghost" onClick={onCancel}>Back</button>
        <button type="submit" className="bz-btn bz-btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

/** One order. The next step is always the blue button. */
export default function OrderModal({ order, onChanged, onClose }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { business } = useAuth();
  const [reference, setReference] = useState('');
  const [usedBefore, setUsedBefore] = useState(false);
  const { currency } = order;

  const act = async (action, anyway = false) => {
    setUsedBefore(false);
    if (action === 'cancel' && !window.confirm(`Cancel order #${order.number}? The customer gets a message.`)) return;
    setBusy(true);
    setProblem('');
    try {
      const { data } = await api.post(`/orders/${order.id}/status`, { action, ...(action === 'confirm' && { seen: order.updated_at }), ...(action === 'paid' && { reference, anyway }) });
      onChanged(data.data.order);
      if (data.data.warning) setProblem(data.data.warning);
    } catch (err) {
      setProblem(err.response?.data?.error || 'This did not work. Please try again.');
      setUsedBefore(!!err.response?.data?.usedBefore);
      onChanged(null); // it may have changed meanwhile, for example in Telegram
    }
    setBusy(false);
  };

  if (editing) {
    return (
      <Modal title={`Change order #${order.number}`} onClose={onClose}>
        <EditForm order={order} onCancel={() => setEditing(false)} onSaved={(next) => { onChanged(next); setEditing(false); }} />
      </Modal>
    );
  }

  const steps = [['confirm', 'Confirm order'], ['on_the_way', 'On the way'], ['delivered', 'Delivered'], ['paid', 'Mark as paid']].filter(([action]) => can(order, action));
  return (
    <Modal title={`Order #${order.number}`} onClose={onClose}>
      <div className="bz-modal-body">
        <div className="bz-row--between">
          <span className="bz-row"><StatusBadge order={order} />{order.paid_at && <span className="bz-badge bz-badge--success">Paid</span>}</span>
          <span className="bz-text-sm bz-text-secondary">{fullTime(order.created_at)}</span>
        </div>
        <ul className="bz-order-lines">
          {order.items.map((i) => (
            <li key={i.id}><span>{i.quantity} × {i.name}{i.option && ` (${i.option})`}</span><span>{i.price === null ? 'no price' : money(i.price * i.quantity, currency)}</span></li>
          ))}
          {(order.delivery_area || Number(order.delivery_fee) > 0) && <li><span>Delivery{order.delivery_area && ` to ${order.delivery_area}`}</span><span>{order.delivery_area && !Number(order.delivery_fee) && currency !== (business?.currency || 'ETB') && business?.delivery_areas?.find((a) => a.name === order.delivery_area)?.price !== 0 ? 'Write the price' : money(order.delivery_fee, currency)}</span></li>}
          <li><strong>Total</strong><strong>{order.total === null ? 'a price is missing' : money(order.total, currency)}</strong></li>
        </ul>
        <dl className="bz-order-facts">
          {order.customer_name && <div><dt>Customer</dt><dd>{order.customer_name}</dd></div>}
          {order.phone && <div><dt>Phone</dt><dd><a href={`tel:${order.phone.replace(/[^+\d]/g, '')}`}>{order.phone}</a></dd></div>}
          {order.address && <div><dt>Address</dt><dd>{order.address}</dd></div>}
          {order.note && <div><dt>Note</dt><dd>{order.note}</dd></div>}
          {order.payment_ref && <div><dt>Transaction</dt><dd>{order.payment_ref}</dd></div>}
        </dl>
        {order.receipt && order.conversation_id && (
          <div>
            <div className="bz-label" style={{ marginBottom: 6 }}>Photo from the customer, probably the receipt</div>
            <Attachment conversationId={order.conversation_id} messageId={order.receipt_message_id} attachment={order.receipt} />
          </div>
        )}
        {can(order, 'paid') && (
          <Field label="Transaction number of the payment, if you have it">
            <input className="bz-input" maxLength={500} autoCapitalize="characters" autoComplete="off" spellCheck={false} value={reference} onChange={(e) => { setReference(e.target.value); setUsedBefore(false); }} placeholder="From the telebirr or bank message" />
          </Field>
        )}
        {problem && <div className="bz-alert bz-alert--warning" role="alert">{problem}</div>}
        {usedBefore && <button type="button" className="bz-btn bz-btn--secondary" disabled={busy} onClick={() => act('paid', true)}>The money arrived: mark as paid anyway</button>}
        {steps.length > 0 && (
          <div className="bz-order-steps">
            {steps.map(([action, label], i) => (
              <button key={action} type="button" className={`bz-btn ${i === 0 ? 'bz-btn--primary' : 'bz-btn--secondary'}`} disabled={busy} onClick={() => act(action)}>{label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="bz-modal-footer" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
        {order.conversation_id && <Link className="bz-btn bz-btn--ghost bz-btn--sm" href={`/conversations?chat=${order.conversation_id}`}>Open chat</Link>}
        {order.status === 'new' && <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={() => setEditing(true)}>Change</button>}
        {can(order, 'unpaid') && <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={() => act('unpaid')}>Not paid after all</button>}
        {can(order, 'cancel') && <button type="button" className="bz-btn bz-btn--ghost bz-btn--delete bz-btn--sm" disabled={busy} onClick={() => act('cancel')}>Cancel order</button>}
      </div>
    </Modal>
  );
}
