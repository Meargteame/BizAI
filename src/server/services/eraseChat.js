import db from '../db/connection.js';

/**
 * Deletes a chat and everything saved about the customer in it: their other
 * chats, contact details, leads and appointments. The counts in the statistics
 * stay, without anything that points to the person.
 * Returns false when this business has no such chat.
 */
async function eraseChat(businessId, conversationId) {
  return db.transaction(async (trx) => {
    const mine = (table) => trx(table).where({ business_id: businessId });
    const conv = await mine('conversations').where({ id: conversationId }).first('id', 'customer_id', 'lead_id', 'is_public');
    if (!conv) return false;

    const customer = conv.customer_id && await mine('customers').where({ id: conv.customer_id }).forUpdate().first('id', 'phone');
    const chats = customer ? await mine('conversations').where({ customer_id: customer.id }).pluck('id') : [conv.id];

    // A lead or booking the owner typed in is only linked by its phone number
    const about = (phoneColumn) => (q) => {
      q.where({ customer_id: customer.id });
      if (customer.phone) q.orWhere((or) => or.whereNull('customer_id').where(phoneColumn, customer.phone));
    };
    const leads = customer ? await mine('leads').where(about('phone')).pluck('id') : [];
    if (conv.is_public && conv.lead_id && !leads.includes(conv.lead_id)) leads.push(conv.lead_id);
    const appointments = customer ? await mine('appointments').where(about('customer_phone')).pluck('id') : [];

    await mine('analytics_events')
      .where((q) => q.whereRaw("event_data->>'conversation_id' = any(?)", [chats])
        .orWhereRaw("event_data->>'lead_id' = any(?)", [leads])
        .orWhereRaw("event_data->>'appointment_id' = any(?)", [appointments])
        .orWhereRaw("event_data->>'customer_id' = ?", [customer?.id || '']))
      .update({ event_data: trx.raw("event_data - 'chat_id' - 'conversation_id' - 'customer_id' - 'lead_id' - 'appointment_id'") });
    await mine('conversations').whereIn('id', chats).del(); // with their messages
    await mine('appointments').whereIn('id', appointments).del();
    await mine('leads').whereIn('id', leads).del();
    if (customer) await mine('customers').where({ id: customer.id }).del(); // with their Telegram number
    return true;
  });
}

export { eraseChat };
