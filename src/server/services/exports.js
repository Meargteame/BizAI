/** Files for the shop: what is saved about one customer, and the orders as a spreadsheet. */
import db from '../db/connection.js';
import { TIME_ZONE } from '../lib/time.js';
import { findCustomerData } from './eraseChat.js';
import { withDetails } from './orders.js';

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short' });
const at = (time) => (time ? clock.format(time) : '');
const day = (date) => (date instanceof Date ? new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short' }).format(date) : String(date));
const itemsText = (order) => order.items.map((i) => `${i.quantity} × ${i.name}${i.option ? ` (${i.option})` : ''}`).join(', ');
const amount = (value) => (value === null || value === undefined ? '' : String(Number(value)));

const WHO = { user: 'Customer', assistant: 'Shop (AI)', owner: 'Shop', system: 'Notice' };

/** "Label: value" lines, without the empty ones. */
const fields = (list) => list.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([label, value]) => `${label}: ${value}`);

/** As text a person can read, or null when this business has no such chat. */
export async function customerCopy(business, conversationId) {
  return db.transaction(async (trx) => {
    const conv = await trx('conversations').where({ id: conversationId, business_id: business.id }).first('id', 'customer_id', 'lead_id', 'is_public');
    const found = conv && await findCustomerData(trx, business.id, conv.customer_id, conv);
    if (!found) return null;
    const { customer } = found;
    const mine = (table) => trx(table).where({ business_id: business.id });
    const accounts = customer ? await mine('channel_identities').where({ customer_id: customer.id }).select('channel', 'external_id') : [];
    const orders = await withDetails(await found.orders().orderBy('number'), trx);
    const appointments = await mine('appointments').whereIn('id', found.appointments).orderBy('date');
    const leads = await mine('leads').whereIn('id', found.leads).orderBy('created_at');
    const chats = await mine('conversations').whereIn('id', found.chats).orderBy('created_at');
    const messages = await trx('messages').whereIn('conversation_id', found.chats).orderBy('created_at').select('conversation_id', 'role', 'content', 'about', 'created_at', 'attachment', 'image_url');

    const section = (title, blocks) => (blocks.length ? ['', title.toUpperCase(), '', blocks.join('\n\n')] : []);
    return [
      `What ${business.name} has saved about this customer, on ${at(new Date())} (Addis Ababa time).`,
      ...section('Customer', customer ? [fields([
        ['Name', customer.name], ['Phone', customer.phone], ['Email', customer.email], ['Notes of the shop', customer.notes],
        ...accounts.map((a) => [`Account (${a.channel})`, a.external_id]), ['First seen', at(customer.created_at)],
      ]).join('\n')] : []),
      ...section('Orders', orders.map((o) => fields([
        ['Order', `#${o.number}, ${at(o.created_at)}, ${o.status}${o.paid_at ? `, paid ${at(o.paid_at)}` : ''}`], ['Products', itemsText(o)],
        ['Total', o.total === null ? '' : `${amount(o.total)} ${o.currency}`], ['Name', o.customer_name], ['Phone', o.phone],
        ['Delivery area', o.delivery_area], ['Address', o.address], ['Note', o.note], ['Transaction number', o.payment_ref],
      ]).join('\n'))),
      ...section('Bookings', appointments.map((a) => fields([
        ['Booking', `${day(a.date)} ${a.start_time?.slice(0, 5) || ''}, ${a.status}`], ['Service', a.service], ['Name', a.customer_name], ['Phone', a.customer_phone], ['Notes', a.notes],
      ]).join('\n'))),
      ...section('Contact details', leads.map((l) => fields([
        ['Saved', at(l.created_at)], ['Name', l.name], ['Phone', l.phone], ['Email', l.email], ['Interest', l.interest], ['Notes', l.notes],
      ]).join('\n'))),
      ...section('Chats', chats.map((c) => [`Chat started ${at(c.created_at)} (${c.channel})`, ...messages.filter((m) => m.conversation_id === c.id)
        .map((m) => `[${at(m.created_at)}] ${WHO[m.role] || m.role}: ${m.about ? `(${m.about}) ` : ''}${m.content}${m.attachment ? ` [${m.attachment.kind}]` : ''}${m.image_url ? ' [picture]' : ''}`)].join('\n'))),
    ].join('\n');
  });
}

/** Excel takes text that begins like this for a formula. A tab keeps it text. */
const cell = (value) => {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `\t${text}`;
  return /[",\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const COLUMNS = [
  ['Order', (o) => o.number], ['Date', (o) => at(o.created_at)], ['Status', (o) => o.status], ['Paid on', (o) => at(o.paid_at)], ['Transaction number', (o) => o.payment_ref],
  ['Customer', (o) => o.customer_name], ['Phone', (o) => o.phone], ['Delivery area', (o) => o.delivery_area], ['Address', (o) => o.address],
  ['Products', itemsText], ['Delivery price', (o) => amount(o.delivery_fee)], ['Total', (o) => amount(o.total)], ['Currency', (o) => o.currency],
  ['From', (o) => o.channel], ['Note', (o) => o.note],
];

/** All orders of the shop. It starts with a mark so that Excel reads Amharic right. */
export async function ordersCsv(businessId) {
  const orders = await withDetails(await db('orders').where({ business_id: businessId }).orderBy('number'));
  const rows = [COLUMNS.map(([title]) => title), ...orders.map((o) => COLUMNS.map(([, value]) => value(o)))];
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
