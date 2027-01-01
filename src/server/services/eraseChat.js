import db from '../db/connection.js';

/**
 * Everything saved about one customer, or only `conv` when nobody is known in it.
 * Deleting and the copy for the customer must find the same things. Null when
 * there is neither.
 */
async function find(trx, businessId, customerId, conv = null) {
  const mine = (table) => trx(table).where({ business_id: businessId });
  const customer = customerId && await mine('customers').where({ id: customerId }).forUpdate().first();
  if (!customer && !conv) return null;
  const chats = customer ? await mine('conversations').where({ customer_id: customer.id }).pluck('id') : [conv.id];

  // A lead or booking the owner typed in is only linked by its phone number
  const about = (phoneColumn) => (q) => {
    q.where({ customer_id: customer.id });
    if (customer.phone) q.orWhere((or) => or.whereNull('customer_id').where(phoneColumn, customer.phone));
  };
  const leads = customer ? await mine('leads').where(about('phone')).pluck('id') : [];
  if (conv?.is_public && conv.lead_id && !leads.includes(conv.lead_id)) leads.push(conv.lead_id);
  const appointments = customer ? await mine('appointments').where(about('customer_phone')).pluck('id') : [];
  const orders = () => mine('orders').where((q) => { q.whereIn('conversation_id', chats); if (customer) q.orWhere({ customer_id: customer.id }); });
  return { customer, chats, leads, appointments, orders };
}

/**
 * The owner's own AI chats can repeat a customer's name or phone number, and
 * nothing links the two. Those that do are deleted whole. This is not part of
 * find(): they speak of other customers too, so they are not in anyone's copy.
 */
async function eraseMentions(trx, businessId, { customer, leads, appointments, orders }) {
  const mine = (table) => trx(table).where({ business_id: businessId });
  const people = [
    ...(customer ? [customer] : []),
    ...await mine('leads').whereIn('id', leads).select('name', 'phone'),
    ...await mine('appointments').whereIn('id', appointments).select('customer_name as name', 'customer_phone as phone'),
    ...await orders().select('customer_name as name', 'phone'),
  ];
  // The last nine digits are the same however the number is written
  const phones = people.map((p) => String(p.phone || '').replace(/\D/g, '').slice(-9)).filter((digits) => digits.length >= 7);
  const names = people.map((p) => String(p.name || '').trim().toLowerCase()).filter((name) => name.length >= 3);
  if (!phones.length && !names.length) return;
  const said = trx('messages').select('conversation_id').where((q) => {
    for (const digits of phones) q.orWhereRaw("regexp_replace(content, '[^0-9]', '', 'g') like ?", [`%${digits}%`]);
    for (const name of names) q.orWhereRaw('strpos(lower(content), ?) > 0', [name]);
  });
  await mine('conversations').where({ channel: 'ai_assistant' }).whereIn('id', said).del();
}

/** Deletes what find() finds. */
async function erase(trx, businessId, customerId, conv = null) {
  const mine = (table) => trx(table).where({ business_id: businessId });
  const found = await find(trx, businessId, customerId, conv);
  if (!found) return false;
  const { customer, chats, leads, appointments, orders } = found;

  await mine('analytics_events')
    .where((q) => q.whereRaw("event_data->>'conversation_id' = any(?)", [chats])
      .orWhereRaw("event_data->>'lead_id' = any(?)", [leads])
      .orWhereRaw("event_data->>'appointment_id' = any(?)", [appointments])
      .orWhereRaw("event_data->>'customer_id' = ?", [customer?.id || '']))
    .update({ event_data: trx.raw("event_data - 'chat_id' - 'conversation_id' - 'customer_id' - 'lead_id' - 'appointment_id'") });
  await eraseMentions(trx, businessId, found);
  // What was sold stays in the shop's numbers, without anything about the person.
  await orders().whereIn('status', ['new', 'cancelled']).del();
  await orders().update({ customer_name: null, phone: null, address: null, note: null, payment_ref: null, customer_id: null, conversation_id: null });
  await mine('conversations').whereIn('id', chats).del(); // with their messages
  await mine('appointments').whereIn('id', appointments).del();
  await mine('leads').whereIn('id', leads).del();
  if (customer) await mine('customers').where({ id: customer.id }).del(); // with their Telegram number
  return true;
}

/**
 * Deletes a chat and everything saved about the customer in it: their other
 * chats, contact details, leads, appointments and open orders. The counts in the statistics
 * stay, without anything that points to the person.
 * Returns false when this business has no such chat.
 */
async function eraseChat(businessId, conversationId) {
  return db.transaction(async (trx) => {
    const conv = await trx('conversations').where({ id: conversationId, business_id: businessId }).first('id', 'customer_id', 'lead_id', 'is_public');
    return !!conv && erase(trx, businessId, conv.customer_id, conv);
  });
}

/** The same for a customer, who may have no chat. Returns false when this business has no such customer. */
const eraseCustomer = (businessId, customerId) => db.transaction((trx) => erase(trx, businessId, customerId));

export { eraseChat, eraseCustomer, find as findCustomerData };
