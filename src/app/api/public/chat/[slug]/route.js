import db from '#server/db/connection.js';
import { fail, ok, route } from '#server/http.js';
import { findBusinessByUsername } from '#server/services/usernames.js';
import { isUuid } from '#server/lib/tenant.js';
import { webVisitor } from '#server/lib/visitor.js';
import { MAX_MESSAGE_LENGTH, publicLimit } from '#server/lib/publicApi.js';
import { loadHistory } from '#server/services/ai.js';
import { answerCustomer } from '#server/services/assistant.js';
import { cameFrom, findProduct } from '#server/services/telegramAbout.js';

// Public customer chatbot interaction
export const POST = route(publicLimit, async (req) => {
  const { message, conversation_id, product_id } = req.body;
  const channel = 'web_widget'; // never trust a caller-supplied channel
  if (typeof message !== 'string' || !message.trim()) {
    return fail(422, 'Message cannot be empty');
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return fail(422, `Message is too long (max ${MAX_MESSAGE_LENGTH} characters)`);
  }

  const business = await findBusinessByUsername(req.params.slug);
  if (!business) {
    return fail(404, 'Business not found');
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
      channel,
      title: message.substring(0, 80),
      status: 'open',
      is_public: true,
    }).returning('*');
    conversation = newConv;
    convId = conversation.id;
  } else {
    await db('conversations').where({ id: convId, business_id: business.id }).update({ updated_at: new Date() });
  }

  // Fetch message history for context
  const pastMessages = await loadHistory(convId, 16);

  // Someone who came from a product may just write "how much is it?"
  const product = await findProduct(business.id, product_id);
  const about = product ? cameFrom(product) : null;

  // Save user's message
  const [sentMsg] = await db('messages').insert({
    conversation_id: convId,
    role: 'user',
    content: message.trim(),
    about,
  }).returning('id');

  const answer = await answerCustomer({
    business, conversationId: convId, channel, messageId: sentMsg.id, history: pastMessages, text: message.trim(), about,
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
    event_data: JSON.stringify({ channel, conversation_id: convId }),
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
      && !conversation.lead_id
      && (answer.role !== 'assistant' || pastMessages.some((m) => m.role === 'user')),
  });
}, 'Failed to process inquiry');
