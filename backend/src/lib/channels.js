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
 * Find or create the customer and lead for a person on a channel.
 * People are identified by the platform's own ID, never by display name.
 */
async function findOrCreateContact({ businessId, channel, externalId, name, phone = null, notes = null, interest }) {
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

    const lead = await trx('leads').where({ business_id: businessId, customer_id: customer.id }).first('id');
    if (!lead) {
      await trx('leads').insert({
        business_id: businessId, customer_id: customer.id, name: customer.name, phone: customer.phone,
        status: 'new', source: channel, interest,
      });
    }
    return customer;
  });
}

module.exports = { findBusinessByConnection, findOrCreateContact };
