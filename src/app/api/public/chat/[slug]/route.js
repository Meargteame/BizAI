import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { findBusinessByUsername } from '#server/services/usernames.js';
import { isUuid } from '#server/lib/tenant.js';
import { webVisitor } from '#server/lib/visitor.js';
import { findContactError, MAX_MESSAGE_LENGTH, publicLimit } from '#server/lib/publicApi.js';
import { loadHistory } from '#server/services/ai.js';
import { answerCustomer } from '#server/services/assistant.js';

// Public customer chatbot interaction
export const POST = route(publicLimit, async (req) => {
  const { message, conversation_id, customer_name, customer_phone, customer_email } = req.body;
  const channel = 'web_widget'; // never trust a caller-supplied channel
  if (typeof message !== 'string' || !message.trim()) {
    return fail(422, 'Message cannot be empty');
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return fail(422, `Message is too long (max ${MAX_MESSAGE_LENGTH} characters)`);
  }
  const contactError = findContactError(req.body);
  if (contactError) return fail(422, contactError);

  const business = await findBusinessByUsername(req.params.slug);
  if (!business) {
    return fail(404, 'Business not found');
  }

  // Identify or create customer if contact info is provided
  let customerId = null;
  let leadId = null;

  if (customer_phone || customer_email) {
    let customerQuery = db('customers').where({ business_id: business.id });
    if (customer_phone) customerQuery = customerQuery.where({ phone: customer_phone });
    else customerQuery = customerQuery.where({ email: customer_email });

    let existingCustomer = await customerQuery.first();

    if (!existingCustomer) {
      const [newCust] = await db('customers').insert({
        business_id: business.id,
        name: customer_name || 'Customer',
        phone: customer_phone || null,
        email: customer_email || null,
        notes: 'Interacted via public web widget',
      }).returning('*');
      existingCustomer = newCust;
    }
    customerId = existingCustomer.id;

    // Automatically create or update lead if business captures leads
    if (business.ai_can_capture_leads) {
      let existingLead = await db('leads')
        .where({ business_id: business.id, customer_id: customerId })
        .first();

      if (!existingLead) {
        const [newLead] = await db('leads').insert({
          business_id: business.id,
          customer_id: customerId,
          name: customer_name || existingCustomer.name,
          phone: customer_phone || existingCustomer.phone,
          email: customer_email || existingCustomer.email,
          status: 'new',
          source: channel,
          interest: message.substring(0, 200),
        }).returning('*');
        leadId = newLead.id;
      } else {
        leadId = existingLead.id;
      }
    }
  }

  // Resolve or create public conversation
  let convId = conversation_id;
  let conversation = null;

  if (isUuid(convId)) {
    conversation = await db('conversations')
      .where({ id: convId, business_id: business.id, is_public: true, channel })
      .first();
  }

  if (!conversation) {
    const [newConv] = await db('conversations').insert({
      business_id: business.id,
      customer_id: customerId,
      lead_id: leadId,
      channel,
      title: message.substring(0, 80),
      status: 'open',
      is_public: true,
    }).returning('*');
    conversation = newConv;
    convId = conversation.id;
  } else {
    // Update customer or lead id on existing conversation if now known
    const updates = { updated_at: new Date() };
    if (customerId && !conversation.customer_id) updates.customer_id = customerId;
    if (leadId && !conversation.lead_id) updates.lead_id = leadId;
    await db('conversations').where({ id: convId, business_id: business.id }).update(updates);
  }

  // Fetch message history for context
  const pastMessages = await loadHistory(convId, 16);

  // Save user's message
  const [sentMsg] = await db('messages').insert({
    conversation_id: convId,
    role: 'user',
    content: message.trim(),
  }).returning('id');

  const answer = await answerCustomer({
    business, conversationId: convId, channel, messageId: sentMsg.id, history: pastMessages, text: message.trim(),
    type: 'public_chat', visitor: webVisitor(req, business.id),
  });
  let savedMsg = null;
  if (answer.content !== null) {
    [savedMsg] = await db('messages').insert({
      conversation_id: convId, role: answer.role, content: answer.content,
    }).returning('id');
  }

  // Log analytics event
  await db('analytics_events').insert({
    business_id: business.id,
    event_type: 'customer_inquiry',
    event_data: JSON.stringify({ channel, conversation_id: convId, customer_id: customerId }),
  });

  return ok({
    reply: answer.content, // null while a person is handling the conversation
    // A customer need not know that there is a draft, only that a person will answer.
    ai_status: answer.content === null ? 'paused' : answer.status, // ok | disabled | limited | error | unverified | paused
    conversation_id: convId,
    sent_message_id: sentMsg.id,
    message_id: savedMsg?.id || null,
    // Ask for contact details once the customer is engaged and not yet
    // known, or at once when the AI could not help them.
    capture_lead: business.ai_can_capture_leads
      && !leadId && !conversation.lead_id
      && (answer.role !== 'assistant' || pastMessages.some((m) => m.role === 'user')),
  });
}, 'Failed to process inquiry');
