/** Phone numbers that customers give in a chat or a form. */
import db from '../db/connection.js';

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** One way of writing it, or null when it is not a full number: 0911 22 33 44 → +251911223344 */
export function normalizePhone(value) {
  const digits = text(value, 40).replace(/\D/g, '');
  if (/^0[79]\d{8}$/.test(digits)) return `+251${digits.slice(1)}`;
  if (/^[79]\d{8}$/.test(digits)) return `+251${digits}`;
  return digits.length >= 10 && digits.length <= 15 && !digits.startsWith('0') ? `+${digits}` : null;
}

/**
 * Stores the number, already normalized, with the customer of a conversation,
 * and makes a lead. Resolves to whether the lead's number is new.
 */
export const storePhone = (businessId, conversationId, { phone, name = '', interest = '' }) => db.transaction(async (trx) => {
  const conv = await trx('conversations').where({ id: conversationId, business_id: businessId }).forUpdate().first();
  let customer = conv.customer_id && await trx('customers').where({ id: conv.customer_id, business_id: businessId }).first();
  if (!customer) {
    // Never an existing customer with the same number: anybody can type one.
    [customer] = await trx('customers').insert({ business_id: businessId, name: name || 'Chat visitor', phone, notes: 'Left a phone number in a chat' }).returning('*');
  } else if (!customer.phone) {
    await trx('customers').where({ id: customer.id }).update({ phone, updated_at: new Date() });
  }
  let lead = await trx('leads').where({ business_id: businessId, customer_id: customer.id }).orderBy('created_at', 'desc').first('id', 'phone');
  const isNew = lead?.phone !== phone;
  if (lead) {
    await trx('leads').where({ id: lead.id }).update({ phone, updated_at: new Date(), ...(interest && { interest }) });
  } else {
    [lead] = await trx('leads').insert({
      business_id: businessId, customer_id: customer.id, name: name || customer.name, phone, status: 'new', source: conv.channel, interest: interest || null,
    }).returning('id');
    await trx('analytics_events').insert({
      business_id: businessId, event_type: 'lead_captured', event_data: JSON.stringify({ channel: conv.channel, lead_id: lead.id, customer_id: customer.id }),
    });
  }
  await trx('conversations').where({ id: conv.id }).update({ customer_id: customer.id, lead_id: lead.id });
  return isNew;
});
