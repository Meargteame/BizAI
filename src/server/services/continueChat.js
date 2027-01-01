/**
 * A customer who began on the chat page goes on in Telegram, with the shop's
 * bot. The random ID of the chat is the only key to it, as on the page itself.
 */
import db from '../db/connection.js';
import { isUuid } from '../lib/tenant.js';
import { findOrCreateContact } from '../lib/channels.js';

/** For the link t.me/the_bot?start=… */
export const PAYLOAD = /^chat_([0-9a-f-]{36})$/;

/** Whose chat it is from now on. Nobody is merged with a customer the shop knew before. */
async function customerFor(business, conv, from) {
  const identity = { business_id: business.id, channel: 'telegram', external_id: String(from.id) };
  const name = [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 255) || from.username || 'Telegram Contact';
  const known = await db('channel_identities').where(identity).first('customer_id');
  const mine = () => db('conversations').where({ business_id: business.id, customer_id: conv.customer_id }).whereNot({ id: conv.id });
  if (!known && conv.customer_id && !await mine().first('id') && !await db('channel_identities').where({ customer_id: conv.customer_id }).first('id')) {
    await db('channel_identities').insert({ ...identity, customer_id: conv.customer_id }).onConflict(['business_id', 'channel', 'external_id']).ignore();
  }
  return findOrCreateContact({
    businessId: business.id, channel: 'telegram', externalId: String(from.id), name,
    notes: from.username ? `Telegram handle: @${from.username}` : null, interest: conv.title?.slice(0, 160) || '', captureLead: business.ai_can_capture_leads,
  });
}

/** Moves the chat to Telegram. Resolves to whether there was one. */
export async function continueInTelegram(business, from, conversationId) {
  const conv = isUuid(conversationId) && await db('conversations').where({ id: conversationId, business_id: business.id, channel: 'web_widget', is_public: true }).first();
  if (!conv) return false;
  const { customerId, leadId } = await customerFor(business, conv, from);
  return db.transaction(async (trx) => {
    const mine = () => trx('conversations').where({ id: conv.id, channel: 'web_widget' });
    if (!await mine().forUpdate().first('id')) return true; // pressed twice
    const phone = conv.customer_id && conv.customer_id !== customerId ? (await trx('customers').where({ id: conv.customer_id }).first('phone'))?.phone : null;
    if (phone) await trx('customers').where({ id: customerId }).whereNull('phone').update({ phone, updated_at: new Date() });
    await trx('orders').where({ conversation_id: conv.id }).update({ customer_id: customerId });
    await trx('appointments').where({ conversation_id: conv.id }).update({ customer_id: customerId });

    const chat = { business_id: business.id, channel: 'telegram', external_chat_id: String(from.id), customer_id: customerId };
    const open = await trx('conversations').where(chat).whereNot({ status: 'closed' }).orderBy('created_at', 'desc').forUpdate().first('id', 'handoff_at', 'handoff_reason');
    if (!open) {
      await mine().update({ ...chat, lead_id: conv.lead_id || leadId, updated_at: new Date() });
      return true;
    }
    for (const table of ['messages', 'orders', 'appointments', 'owner_alerts']) await trx(table).where({ conversation_id: conv.id }).update({ conversation_id: open.id });
    await trx('conversations').where({ id: open.id }).update({
      updated_at: new Date(), ...(conv.handoff_at && !open.handoff_at && { handoff_at: conv.handoff_at, handoff_reason: conv.handoff_reason }),
    });
    await mine().del();
    return true;
  });
}
