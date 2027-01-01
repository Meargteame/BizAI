/** How orders look to the seller. The rules themselves are in server/services/orders.js. */

const STATUS = {
  new: ['To confirm', 'warning'], confirmed: ['Confirmed', 'info'], on_the_way: ['On the way', 'accent'], delivered: ['Delivered', 'success'], cancelled: ['Cancelled', 'muted'],
};

export function StatusBadge({ order }) {
  const [label, color] = STATUS[order.status];
  return <span className={`bz-badge bz-badge--${color}`}>{label}</span>;
}

const SOLD = ['confirmed', 'on_the_way', 'delivered'];
const FROM = { confirm: ['new'], on_the_way: ['confirmed'], delivered: ['confirmed', 'on_the_way'], cancel: ['new', 'confirmed', 'on_the_way'], paid: SOLD, unpaid: SOLD };

export const can = (order, action) => FROM[action].includes(order.status)
  && (action !== 'paid' || !order.paid_at) && (action !== 'unpaid' || !!order.paid_at);

export const money = (value, currency) => `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${!currency || currency === 'ETB' ? 'Birr' : currency}`;

/** Delivered and paid, or cancelled: nothing is left to do. */
export const isDone = (order) => order.status === 'cancelled' || (order.status === 'delivered' && !!order.paid_at);
