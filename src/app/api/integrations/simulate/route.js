import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { answerCustomer } from '#server/services/assistant.js';

// Test and simulate incoming customer inquiry from Telegram or WhatsApp
export const POST = route(member, async (req) => {
  const { channel = 'telegram', customer_name, customer_phone, customer_handle, message } = req.body;
  if (!message || !message.trim()) {
    return fail(422, 'Message cannot be empty');
  }

  const business = await db('businesses').where({ id: req.businessId }).first();
  if (!business) return fail(404, 'Business not found');

  // 1. Identify or register customer
  const name = customer_name || customer_handle || (channel === 'telegram' ? '@telegram_user' : 'WhatsApp Contact');
  const phone = customer_phone || (channel === 'whatsapp' ? '+251 911 000 000' : null);

  let customer = null;
  if (phone) {
    customer = await db('customers').where({ business_id: business.id, phone }).first();
  }

  if (!customer) {
    const [newCust] = await db('customers').insert({
      business_id: business.id,
      name,
      phone,
      notes: `Simulated via ${channel} test`,
    }).returning('*');
    customer = newCust;
  }

  // 2. Capture / Update Lead
  let lead = await db('leads')
    .where({ business_id: business.id, customer_id: customer.id })
    .first();

  if (!lead) {
    const [newLead] = await db('leads').insert({
      business_id: business.id,
      customer_id: customer.id,
      name: customer.name,
      phone: customer.phone,
      status: 'new',
      source: channel,
      interest: message.substring(0, 160),
    }).returning('*');
    lead = newLead;
  } else {
    await db('leads').where({ id: lead.id }).update({
      interest: message.substring(0, 160),
      updated_at: new Date(),
    });
  }

  // 3. Create conversation & message record
  const [conv] = await db('conversations').insert({
    business_id: business.id,
    customer_id: customer.id,
    lead_id: lead.id,
    channel,
    title: `${channel.toUpperCase()} message from ${name}`,
    status: 'open',
    is_public: true,
  }).returning('*');

  await db('messages').insert({
    conversation_id: conv.id,
    role: 'user',
    content: message.trim(),
  });

  // 4. Answer as a real channel would
  const answer = await answerCustomer({
    business, conversationId: conv.id, channel, text: message.trim(), type: `${channel}_simulation`, userId: req.userId,
  });
  if (answer.content !== null) {
    await db('messages').insert({ conversation_id: conv.id, role: answer.role, content: answer.content });
  }

  await db('analytics_events').insert({
    business_id: business.id,
    event_type: 'customer_inquiry',
    event_data: JSON.stringify({ channel, conversation_id: conv.id, lead_id: lead.id }),
  });

  return ok({
    reply: answer.content,
    ai_status: answer.status,
    lead,
    conversation_id: conv.id,
    channel,
  });
}, 'Failed to simulate message');
