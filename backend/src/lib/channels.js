/** Who is on the other end of a channel message, and which business it is for. */
const db = require('../db/connection');

/**
 * The business that owns a channel account, such as a WhatsApp phone_number_id.
 * Returns null when the account is not linked.
 */
async function findBusinessByConnection(channel, externalId) {
  if (typeof externalId !== 'string' || !externalId) return null;
  const row = await db('channel_connections').where({ channel, external_id: externalId }).first('business_id');
  return row?.business_id || null;
}

/**
 * Find or create the customer and lead for a person on a channel. Returns
 * both IDs; leadId is null if there is no lead and `captureLead` is off.
 * People are identified by the platform's own ID, never by display name.
 */
async function findOrCreateContact({ businessId, channel, externalId, name, phone = null, notes = null, interest, captureLead }) {
  return db.transaction(async (trx) => {
    // Serialise first messages from the same person, so they create one record.
    await trx.raw('select pg_advisory_xact_lock(hashtextextended(?, 0))', [`${businessId}:${channel}:${externalId}`]);

    const identity = { business_id: businessId, channel, external_id: externalId };
    let customer = await trx('customers')
      .join('channel_identities as i', 'i.customer_id', 'customers.id')
      .where({ 'i.business_id': businessId, 'i.channel': channel, 'i.external_id': externalId })
      .first('customers.*');

    if (!customer) {
      // The platform has verified this phone number, so it may match an
      // existing customer. A name never may.
      if (phone) {
        customer = await trx('customers')
          .where({ business_id: businessId })
          .whereIn('phone', [phone, `+${phone}`])
          .orderBy('created_at')
          .first();
      }
      if (!customer) {
        [customer] = await trx('customers').insert({ business_id: businessId, name, phone, notes }).returning('*');
      }
      await trx('channel_identities').insert({ ...identity, customer_id: customer.id });
    }

    let lead = await trx('leads').where({ business_id: businessId, customer_id: customer.id }).first('id');
    if (!lead && captureLead) {
      [lead] = await trx('leads').insert({
        business_id: businessId, customer_id: customer.id, name: customer.name, phone: customer.phone,
        status: 'new', source: channel, interest,
      }).returning('id');
    }
    return { customerId: customer.id, leadId: lead?.id || null };
  });
}

/**
 * The open conversation with one person in one chat, or a new one if there is
 * none. The chat matters: what someone wrote privately must not become the
 * history behind a reply in a group.
 */
async function findOrCreateConversation({ businessId, channel, chatId, customerId, leadId, title }) {
  return db.transaction(async (trx) => {
    await trx.raw('select pg_advisory_xact_lock(hashtextextended(?, 0))', [`conversation:${channel}:${chatId}:${customerId}`]);

    const thread = { business_id: businessId, channel, external_chat_id: chatId, customer_id: customerId };
    const existing = await trx('conversations')
      .where(thread)
      .whereNot({ status: 'closed' })
      .orderBy('created_at', 'desc')
      .first('id');
    if (existing) return existing.id;

    const [created] = await trx('conversations')
      .insert({ ...thread, lead_id: leadId, title, status: 'open', is_public: true })
      .returning('id');
    return created.id;
  });
}

module.exports = { findBusinessByConnection, findOrCreateContact, findOrCreateConversation };
