import { useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { totalOf } from '@/lib/cart';
import { savedChat } from '@/lib/chatStore';
import { BottomSheet, formatPrice, Stepper } from './parts';

const DETAILS = 'sellumi_order_details'; // on the customer's own phone, so that nobody types an address twice

function savedDetails() {
  try { return JSON.parse(localStorage.getItem(DETAILS)) || {}; } catch { return {}; }
}

function Field({ label, optional, ...input }) {
  return <label className="sh-field"><span>{label}{optional && <small> (optional)</small>}</span><input {...input} /></label>;
}

/** The order before it is sent. `lines` come from fillCart(). `onSent` gets the server's answer. */
export default function Checkout({ business, slug, telegram, lines, onQuantity, onSent, onClose }) {
  const isTelegram = !!telegram?.initData;
  const [form, setForm] = useState(() => {
    const { name = '', phone = '', address = '', area = '' } = savedDetails();
    return { name, phone, address, area, note: '' };
  });
  // The chat this order belongs to. A new one gets its ID here, so that sending the form again is still the same order.
  const [chat] = useState(() => savedChat(slug) || crypto.randomUUID?.());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const total = totalOf(lines);
  const areas = business.delivery_areas || [];
  const area = areas.find((a) => a.name === form.area); // one from last time may be gone
  // The list of areas is in the shop's money. For an order in another, the shop tells the price.
  const isListed = total.currency === (business.currency || 'ETB');
  const costs = (a) => (!a.price ? 'free' : isListed ? formatPrice(a.price, total.currency) : '');
  const withDelivery = area && (isListed || !area.price) && total.price !== null ? total.price + area.price : total.price;
  const field = (key) => ({ value: form[key], onChange: (e) => setForm((f) => ({ ...f, [key]: e.target.value })) });

  const send = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const { data } = await api.post(`/public/shop/${slug}/order`, {
        ...form, area: area?.name, items: lines.map(({ product_id, option_id, quantity }) => ({ product_id, option_id, quantity })),
        ...(isTelegram ? { init_data: telegram.initData } : { conversation_id: chat }),
      });
      const { name, phone, address, area: chosen } = form;
      try { localStorage.setItem(DETAILS, JSON.stringify({ name, phone, address, area: chosen })); } catch { /* not allowed */ }
      onSent(data.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Your order was not sent. Check your internet and try again.');
      setSending(false);
    }
  };

  return (
    <BottomSheet titleId="sh-order-title" telegram={telegram} onClose={onClose}>
      <h2 id="sh-order-title">Your order</h2>
      <ul className="sh-lines">
        {lines.map((l) => (
          <li key={`${l.product_id} ${l.option_id}`}>
            <span><b>{l.name}</b>{l.option && <small>{l.option}</small>}<small>{formatPrice(l.price === null ? null : l.price * l.quantity, l.currency)}</small></span>
            <Stepper name={l.name} value={l.quantity} min={0} max={l.left} onChange={(q) => onQuantity(l, q)} />
          </li>
        ))}
      </ul>
      {area && <p className="sh-hint">Delivery to {area.name}: {costs(area) || 'the shop tells you the price'}</p>}
      <p className="sh-total"><span>Total{(!area || (!isListed && area.price > 0)) && (business.delivery_info || areas.length > 0) ? ', without delivery' : ''}</span><strong>{withDelivery === null ? 'The shop tells you' : formatPrice(withDelivery, total.currency)}</strong></p>
      <form className="sh-form" onSubmit={send}>
        {!isTelegram && <Field label="Your name" autoComplete="name" maxLength={255} required {...field('name')} />}
        <Field label="Phone number" type="tel" inputMode="tel" autoComplete="tel" placeholder="0911 22 33 44" maxLength={50} required {...field('phone')} />
        {areas.length > 0 && (
          <label className="sh-field">
            <span>Delivery area</span>
            <select {...field('area')} value={area ? form.area : ''}>
              <option value="">Another place, or I pick it up</option>
              {areas.map((a) => <option key={a.name} value={a.name}>{a.name}{costs(a) && ` · ${costs(a)}`}</option>)}
            </select>
          </label>
        )}
        <Field label="Where to deliver" optional autoComplete="street-address" placeholder="Area, building, landmark" maxLength={500} {...field('address')} />
        <Field label="Note" optional maxLength={1000} {...field('note')} />
        {business.delivery_info && <p className="sh-hint">{business.delivery_info}</p>}
        {business.return_info && <p className="sh-hint"><b>Returns and refunds:</b> {business.return_info}</p>}
        <div role="alert">{error && <p className="sh-error">{error}</p>}</div>
        <div className="sh-actions">
          <button type="submit" className="sh-btn" disabled={sending || !telegram}>{sending ? 'Sending…' : 'Send order'}</button>
          <p className="sh-hint">{business.name} confirms it first. You pay nothing now. <Link href="/privacy" target="_blank">Privacy</Link></p>
        </div>
      </form>
    </BottomSheet>
  );
}
