/**
 * Orders. A customer asks for something, in a chat or in the shop's form, and
 * the order waits until the shop confirms it. Names and prices always come
 * from the shop's list, never from the customer or the AI.
 */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { later } from '../lib/later.js';
import { isUuid } from '../lib/tenant.js';
import { areaNamed } from './delivery.js';
import { findReplyProblem, markHandled, sendToCustomer } from './inbox.js';
import { cutText, orderAlertLimit, tellOwner } from './ownerAlerts.js';
import { sameName } from './productImport.js';
import { checkStock, returnStock, takeStock } from './stock.js';

export const MAX_ITEMS = 30;
const MAX_QUANTITY = 999;
const TWICE_MINUTES = 10; // the same form sent again is another press, not another order

/** What can happen to an order, and when. */
const ACTIONS = {
  confirm: { from: ['new'], to: 'confirmed' },
  on_the_way: { from: ['confirmed'], to: 'on_the_way' },
  delivered: { from: ['confirmed', 'on_the_way'], to: 'delivered' },
  cancel: { from: ['new', 'confirmed', 'on_the_way'], to: 'cancelled' },
  paid: { from: ['confirmed', 'on_the_way', 'delivered'], paid: true },
  unpaid: { from: ['confirmed', 'on_the_way', 'delivered'], paid: false },
};
export const ORDER_ACTIONS = Object.keys(ACTIONS);
/** Orders that count as sales. */
export const SOLD = ['confirmed', 'on_the_way', 'delivered'];
const STATUS_TEXT = {
  new: 'waiting for the shop to confirm it', confirmed: 'confirmed', on_the_way: 'on the way', delivered: 'delivered', cancelled: 'cancelled',
};

const cents = (value) => Math.round(Number(value) * 100);
export const money = (value, currency) => `${Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${currency}`;

/** Null when a price is missing. */
function totalOf(items, deliveryFee = 0) {
  if (items.some((i) => i.price === null)) return null;
  return (items.reduce((sum, i) => sum + cents(i.price) * i.quantity, 0) + cents(deliveryFee)) / 100;
}

const nameOf = (item) => `${item.name}${item.option ? ` (${item.option})` : ''}`;
export const itemLine = (item, currency) => `${item.quantity} × ${nameOf(item)}${item.price === null ? '' : `: ${money(cents(item.price) * item.quantity / 100, currency)}`}`;

export const loadItems = (orderIds, trx = db) => trx('order_items').whereIn('order_id', orderIds).orderBy('sort_order');

/** Adds `items`, and as `receipt` what the photo in the chat is: { kind, name }. */
export async function withDetails(orders, trx = db) {
  if (!orders.length) return [];
  const items = Map.groupBy(await loadItems(orders.map((o) => o.id), trx), (i) => i.order_id);
  const receipts = await trx('messages').whereIn('id', orders.map((o) => o.receipt_message_id).filter(Boolean)).whereNotNull('attachment').select('id', 'attachment');
  return orders.map((o) => {
    const file = receipts.find((m) => m.id === o.receipt_message_id)?.attachment;
    return { ...o, items: items.get(o.id) || [], receipt: file ? { kind: file.kind, name: file.name } : null };
  });
}

/** The order with its `items`, or null. */
export async function findOrder(businessId, id, trx = db) {
  const order = isUuid(id) && await trx('orders').where({ id, business_id: businessId }).first();
  return order ? (await withDetails([order], trx))[0] : null;
}

/**
 * What the customer wants as lines of an order. `wanted` is a list of
 * { product_id, option_id, quantity } from the form, or of { product, option,
 * quantity } with names from the AI. Throws a UserError that says what is wrong.
 */
export async function readItems(business, wanted) {
  if (!Array.isArray(wanted) || !wanted.length) throw new UserError(422, 'Choose at least one product.');
  if (wanted.length > MAX_ITEMS) throw new UserError(422, `At most ${MAX_ITEMS} different products fit in one order.`);
  const [products, options] = await Promise.all([
    db('products').where({ business_id: business.id }).select('id', 'name', 'price', 'currency', 'is_available', 'stock'),
    db('product_options').where({ business_id: business.id }).orderBy('sort_order'),
  ]);
  const lines = [];
  for (const w of wanted) {
    const quantity = w?.quantity === undefined ? 1 : Number(w.quantity);
    const product = products.find((p) => (w?.product_id ? p.id === w.product_id : typeof w?.product === 'string' && sameName(p.name, w.product)));
    if (!product) throw new UserError(404, w?.product_id ? 'One of the products is no longer sold here.' : `There is no product "${String(w?.product || '').slice(0, 100)}". Use the exact name from the list.`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new UserError(422, `Choose between 1 and ${MAX_QUANTITY} of ${product.name}.`);
    if (!product.is_available) throw new UserError(409, `${product.name} is not available right now.`);
    const choices = options.filter((o) => o.product_id === product.id);
    const option = choices.find((o) => (w.option_id ? o.id === w.option_id : typeof w.option === 'string' && sameName(o.name, w.option))) || null;
    const open = choices.filter((o) => o.is_available).map((o) => o.name).join(', ');
    if (choices.length && !option) throw new UserError(422, `Choose one of these for ${product.name}: ${open || 'none is available right now'}.`);
    if (option && !option.is_available) throw new UserError(409, `${product.name} (${option.name}) is sold out.${open ? ` Still available: ${open}.` : ''}`);
    const same = lines.find((l) => l.product_id === product.id && l.option_id === (option?.id || null));
    if (same) same.quantity = Math.min(MAX_QUANTITY, same.quantity + quantity);
    else {
      lines.push({
        product_id: product.id, option_id: option?.id || null, name: product.name, option: option?.name || null,
        price: option?.price ?? product.price, currency: product.currency || business.currency || 'ETB', quantity, stock: option ? option.stock : product.stock,
      });
    }
  }
  checkStock(lines);
  if (new Set(lines.map((l) => l.currency)).size > 1) throw new UserError(422, 'These products have prices in different currencies. Please order them one by one.');
  return lines;
}

const signatureOf = (order, items) => JSON.stringify([
  order.phone || null, order.address || null, order.note || null, order.delivery_area || null,
  items.map((i) => [i.product_id, i.option_id, i.quantity]).sort((a, b) => String(a).localeCompare(String(b))),
]);

/**
 * Stores what the customer in `conv` wants. With `replace`, an order of this
 * chat that the shop has not confirmed yet is changed instead: the AI hears
 * "make it three" and "my address is …" one after the other. Without it, the
 * same order twice in a row counts once. The area "none" takes the area away.
 * Resolves to { order, isNew, isChanged }.
 */
export async function placeOrder(business, conv, lines, { name = null, phone = null, address = null, note = null, area = null }, { replace = false } = {}) {
  const isNone = typeof area === 'string' && area.trim().toLowerCase() === 'none';
  const place = isNone ? null : areaNamed(business, area);
  const shopCurrency = business.currency || 'ETB';
  return db.transaction(async (trx) => {
    await trx('businesses').where({ id: business.id }).forUpdate().first('id'); // one at a time, so that every number is used once
    const { customer_id } = await trx('conversations').where({ id: conv.id }).first('customer_id');
    const customer = customer_id && await trx('customers').where({ id: customer_id }).first('name', 'phone');
    const open = await trx('orders').where({ business_id: business.id, conversation_id: conv.id, status: 'new' })
      .orderBy('number', 'desc').forUpdate().first('*', trx.raw('created_at > now() - make_interval(mins => ?) as is_recent', [TWICE_MINUTES]));
    const openItems = open ? await loadItems([open.id], trx) : [];
    const { is_recent: isRecent, ...before } = open || {};
    const kept = replace && open ? before : {};
    const { currency } = lines[0];
    const sameMoney = kept.currency === currency;
    // Another address than before may be in another area, or in none. More detail about the same one is not.
    const [was, now] = [kept.address, address].map((a) => a?.trim().toLowerCase());
    const moved = !!was && !!now && !was.includes(now) && !now.includes(was);
    // Only a price that came with an area goes with it: one the shop wrote by hand stays.
    const dropped = !place && (isNone || moved) && !!kept.delivery_area;
    const areaName = dropped ? null : place?.name || kept.delivery_area || null;
    const details = {
      customer_name: name || kept.customer_name || customer?.name || null, phone: phone || kept.phone || customer?.phone || null,
      address: address || kept.address || null, note: note || kept.note || null, delivery_area: areaName,
    };
    // A price the shop has corrected stays, as long as the area is the same
    // The list of areas is in the shop's money: its price never goes onto an order in another.
    const listed = currency === shopCurrency ? (business.delivery_areas || []).find((a) => a.name === areaName)?.price : 0;
    const isKept = sameMoney && areaName === (kept.delivery_area || null);
    const fee = dropped ? 0 : isKept ? Number(kept.delivery_fee || 0) : Number(listed || 0);
    // What the shop has corrected stays, also when the customer adds an address or changes how many.
    if (sameMoney) {
      const before = (l) => openItems.find((i) => i.product_id === l.product_id && i.option_id === l.option_id)?.price;
      lines = lines.map((l) => ({ ...l, price: before(l) ?? l.price }));
    }
    const isSame = open && signatureOf(open, openItems) === signatureOf(details, lines);
    if (isSame && (replace || isRecent)) return { order: { ...before, items: openItems }, isNew: false, isChanged: false };

    const values = { ...details, customer_id, currency, delivery_fee: fee, total: totalOf(lines, fee), updated_at: new Date() };
    let order;
    if (replace && open) {
      [order] = await trx('orders').where({ id: open.id }).update(values).returning('*');
      await trx('order_items').where({ order_id: open.id }).del();
    } else {
      const { last } = await trx('orders').where({ business_id: business.id }).max('number as last').first();
      [order] = await trx('orders').insert({ ...values, business_id: business.id, number: (last || 0) + 1, conversation_id: conv.id, channel: conv.channel }).returning('*');
      await trx('analytics_events').insert({ business_id: business.id, event_type: 'order_placed', event_data: JSON.stringify({ channel: conv.channel, conversation_id: conv.id }) });
    }
    const items = await trx('order_items').insert(lines.map((l, i) => ({ order_id: order.id, product_id: l.product_id, option_id: l.option_id, name: l.name, option: l.option, price: l.price, quantity: l.quantity, sort_order: i }))).returning('*');
    await trx('conversations').where({ id: conv.id }).update({ handoff_at: trx.fn.now(), handoff_reason: `Order #${order.number} waits for your OK`, updated_at: new Date() });
    return { order: { ...order, items }, isNew: !(replace && open), isChanged: !!(replace && open) };
  });
}

/* ── What the owner sees in Telegram ── */

const HEADLINES = { new: '🛒 New order', confirmed: '✅ Confirmed order', on_the_way: '🚚 On the way: order', delivered: '📦 Delivered order', cancelled: '✖️ Cancelled order' };

/** The order has an area, but the shop's price for it is in other money than the order. A free area is free in any. */
export const isDeliveryUntold = (business, order) => !!order.delivery_area && !Number(order.delivery_fee) && order.currency !== (business.currency || 'ETB')
  && (business.delivery_areas || []).find((a) => a.name === order.delivery_area)?.price !== 0;

export function orderText(order, business) {
  const { currency } = order;
  const untold = isDeliveryUntold(business, order);
  const max = 60; // characters of a name, so that a long order still fits
  return [
    `${HEADLINES[order.status]} #${order.number}${order.customer_name ? ` from ${cutText(order.customer_name, max)}` : ''}`,
    ...order.items.slice(0, 15).map((i) => itemLine({ ...i, name: cutText(i.name, max) }, currency)),
    order.items.length > 15 && `and ${order.items.length - 15} more`,
    (order.delivery_area || Number(order.delivery_fee) > 0) && `Delivery${order.delivery_area ? ` to ${order.delivery_area}` : ''}: ${untold ? 'write the price on the site' : money(order.delivery_fee, currency)}`,
    `Total${untold ? ', without delivery' : ''}: ${order.total === null ? 'a price is missing' : money(order.total, currency)}${order.paid_at ? ' · paid 💵' : ''}`,
    '',
    order.phone && `Phone: ${order.phone}`,
    order.address && `Address: ${cutText(order.address, 300)}`,
    order.note && `Note: ${cutText(order.note, 300)}`,
  ].filter((line) => typeof line === 'string').join('\n').trim();
}

const BUTTONS = {
  confirm: '✅ Confirm', cancel: '✖️ Cancel', on_the_way: '🚚 On the way', delivered: '📦 Delivered', paid: '💵 Paid',
};
export const canDo = (order, action) => ACTIONS[action].from.includes(order.status) && (ACTIONS[action].paid === undefined || !!order.paid_at !== ACTIONS[action].paid);

export function orderButtons(order) {
  const button = (action) => ({ text: BUTTONS[action], callback_data: `o:${action}:${order.id}${action === 'confirm' ? `:${order.updated_at.getTime().toString(36)}` : ''}` });
  const row = ['confirm', 'on_the_way', 'delivered', 'paid'].filter((a) => canDo(order, a)).map(button);
  return [
    ...(row.length ? [row] : []),
    [...(canDo(order, 'cancel') ? [button('cancel')] : []), { text: 'Open the order', url: `${config.publicUrl}/orders?order=${order.id}` }],
  ];
}

/** `intro` comes first, such as "Sara has changed it:". */
export async function alertOrder(business, order, { intro = null, file = null } = {}) {
  if (await orderAlertLimit(business.id, order)) return;
  await tellOwner(business, `${intro ? `${intro}\n\n` : ''}${orderText(order, business)}${order.conversation_id ? '\n\nReply to this message to write to the customer.' : ''}`, orderButtons(order), { conversationId: order.conversation_id, file });
}

/* ── What the customer gets ── */

const TEXTS = {
  en: {
    placed: (n, shop) => `We have your order #${n}. ${shop} will confirm it here. Nothing is final until then.`,
    confirm: (n) => `✅ Your order #${n} is confirmed.`,
    on_the_way: (n) => `🚚 Your order #${n} is on the way.`,
    cancel: (n) => `Order #${n} was cancelled. If you have a question, write it here.`,
    paid: (n) => `💵 We have received your payment for order #${n}. Thank you!`,
    total: 'Total', delivery: 'Delivery', untold: 'the shop tells you the price', without: 'without delivery', pay: 'How to pay', receipt: 'After paying, you can send a photo of the receipt here.',
  },
  am: {
    placed: (n, shop) => `ትዕዛዝዎ #${n} ደርሶናል። ${shop} እዚህ ያረጋግጥልዎታል። እስከዚያ ድረስ የመጨረሻ አይደለም።`,
    confirm: (n) => `✅ ትዕዛዝዎ #${n} ተረጋግጧል።`,
    on_the_way: (n) => `🚚 ትዕዛዝዎ #${n} በመንገድ ላይ ነው።`,
    cancel: (n) => `ትዕዛዝ #${n} ተሰርዟል። ጥያቄ ካለዎት እዚህ ይጻፉ።`,
    paid: (n) => `💵 የትዕዛዝ #${n} ክፍያ ደርሶናል። እናመሰግናለን!`,
    total: 'ጠቅላላ', delivery: 'ማድረሻ', untold: 'ዋጋውን ሱቁ ይነግርዎታል', without: 'ያለ ማድረሻ', pay: 'አከፋፈል', receipt: 'ከከፈሉ በኋላ የደረሰኙን ፎቶ እዚህ መላክ ይችላሉ።',
  },
};

/** "am" or "en": what the owner chose, or else what the customer writes. */
export async function languageOf(business, conversationId, hint = null) {
  if (['am', 'en'].includes(business.ai_language_preference)) return business.ai_language_preference;
  const last = await db('messages').where({ conversation_id: conversationId, role: 'user' }).orderBy('created_at', 'desc').first('content');
  return /[\u1200-\u137F]/.test(last?.content || '') || hint === 'am' ? 'am' : 'en';
}

/** `action` is "placed" or one of the actions above. */
export async function customerText(business, order, action, languageHint = null) {
  const t = TEXTS[await languageOf(business, order.conversation_id, languageHint)];
  const withItems = ['placed', 'confirm'].includes(action);
  const untold = isDeliveryUntold(business, order);
  return [
    t[action](order.number, business.name),
    withItems && ['', ...order.items.map((i) => itemLine(i, order.currency)),
      (order.delivery_area || Number(order.delivery_fee) > 0) && `${t.delivery}${order.delivery_area ? ` (${order.delivery_area})` : ''}: ${untold ? t.untold : money(order.delivery_fee, order.currency)}`,
      order.total !== null && `${t.total}${untold ? ` (${t.without})` : ''}: ${money(order.total, order.currency)}`].filter((line) => line !== false).join('\n'),
    action === 'confirm' && business.payment_info && `\n${t.pay}: ${business.payment_info}`,
    action === 'confirm' && ['telegram', 'telegram_business'].includes(order.channel) && t.receipt,
  ].filter(Boolean).join('\n').slice(0, 4000);
}

/** What the shop has decided. Resolves to a warning for the owner, or null when the customer was told. */
export async function tellChat(business, conversationId, text) {
  const notTold = (why) => `Saved, but the customer did not get a message. ${why}`;
  const conv = conversationId && await db('conversations').where({ id: conversationId, business_id: business.id }).first();
  if (!conv) return notTold('There is no chat with them any more.');
  const problem = await findReplyProblem(conv);
  if (problem) return notTold(problem);
  try {
    // In the owner's name: they pressed the button.
    return (await sendToCustomer(conv, 'owner', text)).warning;
  } catch (err) {
    if (err instanceof UserError) return notTold(err.message);
    throw err;
  }
}

/** "ft 2701 abc" and "FT2701ABC" are one number. Null when there is none. */
function readReference(value) {
  if (value === undefined || value === null || value === '') return null;
  // Spaces, unseen characters and a full stop come along when copying.
  const reference = typeof value === 'string' ? value.replace(/[\s\u200B-\u200F\u2060\uFEFF]+/g, '').replace(/\.+$/, '').toUpperCase() : '';
  // Anything else is more than the number, such as the whole message of the bank.
  if (!/^[A-Z0-9/-]{4,40}$/.test(reference)) throw new UserError(422, 'Check the transaction number: copy it from the message of telebirr or your bank.');
  return reference;
}

/** Resolves to { order, warning }. `seen` is the updated_at of the order as the owner saw it. With `silent` the customer gets no message. `reference` is the transaction number of a payment; one that another order has is refused unless `anyway`. Throws a UserError when the order is no longer where this is possible. */
export async function changeOrder(business, id, action, { silent = false, seen = null, reference = null, anyway = false } = {}) {
  const { from, to, paid } = ACTIONS[action];
  const ref = action === 'paid' ? readReference(reference) : null;
  const { changed, soldOut } = await db.transaction(async (trx) => {
    await trx('businesses').where({ id: business.id }).forUpdate().first('id'); // first, like in placeOrder()
    const query = trx('orders').where({ business_id: business.id, id }).whereIn('status', from);
    if (seen) query.whereRaw("date_trunc('milliseconds', updated_at) = ?", [seen]);
    if (paid !== undefined) query[paid ? 'whereNull' : 'whereNotNull']('paid_at');
    const [row] = await query.update({
      updated_at: new Date(), ...(to && { status: to }), ...(action === 'confirm' && { confirmed_at: new Date() }), ...(paid !== undefined && { paid_at: paid ? new Date() : null, payment_ref: ref }),
    }).returning(['id', 'number']);
    const twin = row && ref && !anyway && await trx('orders').where({ business_id: business.id, payment_ref: ref }).whereNot({ id }).first('number');
    // Nothing is saved then
    if (twin) throw new UserError(409, `This transaction number was already used for order #${twin.number}. Check in telebirr or your bank that the money really arrived.`, { usedBefore: twin.number });
    const items = row && ['confirm', 'cancel'].includes(action) ? await loadItems([id], trx) : [];
    if (action === 'cancel') await returnStock(trx, business.id, items);
    return { changed: !!row, soldOut: action === 'confirm' ? await takeStock(trx, business.id, row, items) : [] };
  });
  const order = await findOrder(business.id, id);
  if (!order) throw new UserError(404, 'Order not found');
  if (!changed && seen && from.includes(order.status) && order.updated_at.getTime() !== seen.getTime()) throw new UserError(409, `Order #${order.number} has changed. Look at it again, then confirm it.`);
  if (!changed) throw new UserError(409, `Order #${order.number} is ${STATUS_TEXT[order.status]}${order.paid_at ? ' and paid' : ''} already.`);

  if (soldOut.length) {
    later(() => tellOwner(business, `Sold out now: ${cutText(soldOut.join(', '), 500)}. Customers cannot order it until you change the number under Products.`, [[{ text: 'Open products', url: `${config.publicUrl}/products` }]])
      .catch((err) => console.error('Owner alert error:', err.message)));
  }
  if (action === 'confirm' && order.customer_id) {
    await db('leads').where({ business_id: business.id, customer_id: order.customer_id }).update({ status: 'converted', updated_at: new Date() });
  }
  if (order.conversation_id) await markHandled(order.conversation_id);
  const isSilent = silent || ['delivered', 'unpaid'].includes(action); // the customer has it in their hands
  return { order, warning: isSilent ? null : await tellChat(business, order.conversation_id, await customerText(business, order, action)) };
}

/** The owner corrects an order before confirming it. */
export async function editOrder(business, id, { items, delivery_fee: fee, phone, address, note }) {
  const amount = (value, what) => {
    const n = Number(value);
    if (value === '' || value === null || !Number.isFinite(n) || n < 0 || n > 9_999_999_999) throw new UserError(422, `Check ${what}.`);
    return cents(n) / 100;
  };
  const line = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) || null : null);
  return db.transaction(async (trx) => {
    const order = isUuid(id) && await trx('orders').where({ id, business_id: business.id }).forUpdate().first();
    if (!order) throw new UserError(404, 'Order not found');
    if (order.status !== 'new') throw new UserError(409, 'Only an order that is not confirmed yet can be changed.');
    const lines = await loadItems([order.id], trx);
    if (items !== undefined) {
      if (!Array.isArray(items)) throw new UserError(422, 'Check the products.');
      for (const change of items) {
        const item = lines.find((l) => l.id === change?.id);
        if (!item) throw new UserError(404, 'The customer has changed this order. Please open it again.');
        const quantity = Number(change.quantity);
        if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY) throw new UserError(422, `Check how many of ${item.name}.`);
        Object.assign(item, { quantity, price: change.price === null || change.price === '' ? null : amount(change.price, `the price of ${item.name}`) });
      }
      if (lines.every((l) => l.quantity === 0)) throw new UserError(422, 'An order needs at least one product. To stop it, press Cancel order.');
      for (const { id: itemId, quantity, price } of lines) {
        if (quantity === 0) await trx('order_items').where({ id: itemId }).del();
        else await trx('order_items').where({ id: itemId }).update({ quantity, price });
      }
    }
    const deliveryFee = fee === undefined ? order.delivery_fee : amount(fee || 0, 'the delivery price');
    await trx('orders').where({ id: order.id }).update({
      delivery_fee: deliveryFee, total: totalOf(lines.filter((l) => l.quantity > 0), deliveryFee), updated_at: new Date(),
      ...(phone !== undefined && { phone: line(phone, 50) }), ...(address !== undefined && { address: line(address, 500) }), ...(note !== undefined && { note: line(note, 1000) }),
    });
    return findOrder(business.id, order.id, trx);
  });
}

/* ── What the AI knows ── */

/** A group on Telegram has a negative number. */
export const isGroup = (conv) => String(conv.external_chat_id || '').startsWith('-');

/** The latest orders of the person in this conversation, newest first. */
export async function ordersIn(conversationId) {
  const conv = await db('conversations').where({ id: conversationId }).first('id', 'business_id', 'customer_id', 'external_chat_id', 'channel');
  if (!conv || isGroup(conv)) return []; // others read along there
  // On the chat page anybody can type anybody's number, so there and from there only this chat counts.
  const isKnown = conv.customer_id && conv.channel !== 'web_widget';
  const orders = await db('orders').where({ business_id: conv.business_id })
    .where((q) => { q.where({ conversation_id: conv.id }); if (isKnown) q.orWhere((or) => or.where({ customer_id: conv.customer_id }).whereNot({ channel: 'web_widget' })); })
    .orderBy('number', 'desc').limit(3);
  const items = orders.length ? await loadItems(orders.map((o) => o.id)) : [];
  return orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id) }));
}

/** Only what the shop wrote: priceCheck.js believes it, so nothing in it may come from the customer. */
export const amountsOf = (o) => `Order #${o.number}: ${o.items.map((i) => itemLine(i, o.currency)).join('; ')}. ${
  Number(o.delivery_fee) > 0 ? `Delivery: ${money(o.delivery_fee, o.currency)}. ` : ''}${
  o.total === null ? 'The total is not known yet' : `Total: ${money(o.total, o.currency)}`}.`;

export const describeOrder = (o, business) => `${amountsOf(o)} ${isDeliveryUntold(business, o) ? 'The total is without delivery: the shop tells that price. ' : ''}${
  o.delivery_area ? `Delivery area: ${o.delivery_area}. ` : ''}${o.address ? `To: ${JSON.stringify(cutText(o.address, 200))}. ` : ''}It is ${STATUS_TEXT[o.status]}${SOLD.includes(o.status) ? (o.paid_at ? ', and paid' : ', and not paid yet') : ''}.`;

/** A photo in a chat with an unpaid order is probably the receipt. Resolves to that order, or null. */
export async function linkReceipt(businessId, conversationId, messageId) {
  const open = await db('orders').where({ business_id: businessId, conversation_id: conversationId, paid_at: null })
    .whereIn('status', SOLD).orderBy('number', 'desc').first('id');
  if (!open) return null;
  await db('orders').where({ id: open.id }).update({ receipt_message_id: messageId, updated_at: new Date() });
  return findOrder(businessId, open.id);
}
