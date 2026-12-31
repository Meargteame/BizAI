import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { findBusinessByUsername } from '#server/services/usernames.js';
import { isUuid } from '#server/lib/tenant.js';
import { later } from '#server/lib/later.js';
import { findContactError, publicLimit } from '#server/lib/publicApi.js';
import { alertContact } from '#server/services/ownerAlerts.js';

// Direct lead capture / contact form
export const POST = route(publicLimit, async (req) => {
  const contactError = findContactError(req.body);
  if (contactError) return fail(422, contactError);

  const text = (value) => (typeof value === 'string' && value.trim()) || null;
  const name = text(req.body.name);
  const phone = text(req.body.phone);
  const email = text(req.body.email);
  const notes = text(req.body.notes);
  const interest = text(req.body.interest)?.slice(0, 500) || null; // column limit
  const source = 'web_form';
  if (!name || (!phone && !email)) {
    return fail(422, 'Name and either phone or email are required');
  }

  const business = await findBusinessByUsername(req.params.slug);
  if (!business) {
    return fail(404, 'Business not found');
  }

  if (!business.ai_can_capture_leads) {
    return fail(403, 'This business is not collecting contact details online');
  }

  // The chat it came from, so the owner sees what the customer asked
  const conversation = isUuid(req.body.conversation_id) && await db('conversations')
    .where({ id: req.body.conversation_id, business_id: business.id, is_public: true, channel: 'web_widget' })
    .first('id', 'customer_id');

  // Never an existing customer with the same phone or email: anybody can type one.
  let customer = conversation?.customer_id
    && await db('customers').where({ id: conversation.customer_id, business_id: business.id }).first();

  if (!customer) {
    const [newCustomer] = await db('customers').insert({
      business_id: business.id,
      name,
      phone,
      email,
      notes: notes || 'Submitted contact form',
    }).returning('*');
    customer = newCustomer;
  }

  // Create lead
  const [lead] = await db('leads').insert({
    business_id: business.id,
    customer_id: customer.id,
    name,
    phone,
    email,
    interest,
    notes,
    source,
    status: 'new',
  }).returning('*');

  if (conversation) {
    await db('conversations')
      .where({ id: conversation.id, business_id: business.id })
      .whereNull('lead_id')
      .update({ lead_id: lead.id, customer_id: customer.id, updated_at: new Date() });
  }

  await db('analytics_events').insert({
    business_id: business.id,
    event_type: 'lead_captured',
    event_data: JSON.stringify({ channel: source, lead_id: lead.id, customer_id: customer.id }),
  });

  later(() => alertContact(business, lead, conversation?.id).catch((err) => console.error('Owner alert error:', err.message)));

  return ok({
    // Internal IDs stay private.
    lead: { name: lead.name, interest: lead.interest, status: lead.status },
    message: 'Thank you! We have received your request and will follow up shortly.',
  }, 201);
}, 'Failed to submit contact request');
