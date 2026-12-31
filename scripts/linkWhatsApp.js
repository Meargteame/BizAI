/**
 * Link a WhatsApp number to a business.
 *
 *   npm run whatsapp:link -- <business-slug> <phone_number_id> [+251911000000]
 *
 * The phone number itself is only shown to the owner.
 *
 * This is an administrator command on purpose. If owners could enter the ID
 * themselves, one could claim another business's number and receive its messages.
 */
import '../src/server/env.js';
import db from '../src/server/db/connection.js';

async function main() {
  const [slug, phoneNumberId, number] = process.argv.slice(2);
  if (!slug || !/^\d{5,30}$/.test(phoneNumberId || '') || (number && !/^\+\d{8,15}$/.test(number))) {
    throw new Error('Usage: npm run whatsapp:link -- <business-slug> <phone_number_id> [+251911000000]');
  }
  const business = await db('businesses').where({ slug }).first('id', 'name');
  if (!business) throw new Error(`No business with slug "${slug}"`);

  await db('channel_connections')
    .insert({ business_id: business.id, channel: 'whatsapp', external_id: phoneNumberId })
    .onConflict(['channel', 'external_id'])
    .ignore();
  const link = await db('channel_connections').where({ channel: 'whatsapp', external_id: phoneNumberId }).first('business_id');
  if (link.business_id !== business.id) throw new Error('That number is already linked to a different business');
  if (number) await db('channel_connections').where({ channel: 'whatsapp', external_id: phoneNumberId }).update({ display_name: number });
  console.log(`✅ ${phoneNumberId} is linked to ${business.name}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  });
