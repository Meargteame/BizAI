import db from '#server/db/connection.js';
import { empty, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { findOrCreateContact, findOrCreateConversation } from '#server/lib/channels.js';
import { telegramVisitor } from '#server/lib/visitor.js';
import { loadHistory } from '#server/services/ai.js';
import { answerCustomer } from '#server/services/assistant.js';
import * as telegram from '#server/services/telegram.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';

/** What the customer wrote. Text sent with a photo or file is its caption. */
function telegramText(message) {
  if (typeof message?.text === 'string') return message.text;
  if (typeof message?.caption === 'string' && message.caption) return `[Attachment] ${message.caption}`;
  return null;
}

// Real incoming Telegram Bot Webhook
export const POST = route(async (req) => {
  if (!webhookAuth.telegramWebhooksEnabled()) return empty(503);

  // Authenticate before reading anything else from the request.
  // A bot connected under Integrations also sends its bot_id; one registered
  // by hand does not.
  const { business_id: businessId, bot_id: botId } = req.query;
  if (!isUuid(businessId) || (botId !== undefined && !/^\d{1,20}$/.test(botId))
    || !webhookAuth.verifyTelegram(req, businessId.toLowerCase(), botId)) {
    return empty(401);
  }

  const update = req.body;
  if (!Number.isSafeInteger(update?.update_id)) return empty(400);
  const text = telegramText(update.message);
  if (text === null || !update.message.chat) {
    return empty(200); // authentic, but nothing written
  }
  const senderId = update.message.from?.id;
  if (!Number.isSafeInteger(senderId)) return empty(200); // no identifiable person

  let claim = null;
  let exchange = null;
  try {
    // A bot that was disconnected or replaced must not go on answering.
    if (botId && !(await telegram.isConnectedBot(businessId, botId))) return empty(401);

    const { chat, from } = update.message;
    const business = await db('businesses').where({ id: businessId }).first();
    if (!business) return empty(401);

    const event = { channel: 'telegram', scope: business.id, eventId: update.update_id, businessId: business.id };
    const state = await webhookAuth.claimEvent(event);
    if (state !== 'claimed') return empty(state === 'done' ? 200 : 503);
    claim = event;

    // Telegram sends this when someone opens the bot. It is not a question, so
    // it needs no AI answer and must not become the topic of the conversation.
    if (/^\/start(@\w+)?(\s|$)/.test(text)) {
      await webhookAuth.completeEvent(event);
      return Response.json({
        method: 'sendMessage',
        chat_id: chat.id,
        text: `Welcome to ${business.name}! Write your question here.\n\nእንኳን ወደ ${business.name} በደህና መጡ! ጥያቄዎን እዚህ ይጻፉ።`,
      });
    }

    const senderName = [from?.first_name, from?.last_name].filter(Boolean).join(' ') || from?.username || 'Telegram Contact';

    const { customerId, leadId } = await findOrCreateContact({
      businessId: business.id,
      channel: 'telegram',
      externalId: String(senderId),
      name: senderName,
      notes: from.username ? `Telegram handle: @${from.username}` : null,
      interest: text.substring(0, 160),
      captureLead: business.ai_can_capture_leads,
    });
    const conversationId = await findOrCreateConversation({
      businessId: business.id,
      channel: 'telegram',
      chatId: String(chat.id),
      customerId,
      leadId,
      title: text.substring(0, 80),
    });

    // Both messages carry the update ID, so an attempt that was cut short can
    // be removed and redone without leaving copies.
    exchange = { conversation_id: conversationId, external_id: String(update.update_id) };
    await db('messages').where(exchange).del();
    const history = await loadHistory(conversationId, 16);
    await db('messages').insert({ ...exchange, role: 'user', content: text });
    await db('conversations').where({ id: conversationId, business_id: business.id }).update({ updated_at: new Date() });

    const answer = await answerCustomer({
      business, conversationId, history, text,
      type: 'telegram_webhook', visitor: telegramVisitor(senderId, business.id),
    });
    // Store exactly what is sent.
    const reply = answer.content === null ? null : telegram.fit(answer.content);
    if (reply !== null) await db('messages').insert({ ...exchange, role: answer.role, content: reply });

    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'customer_inquiry',
      event_data: JSON.stringify({ channel: 'telegram', chat_id: chat.id, conversation_id: conversationId }),
    });
    await webhookAuth.completeEvent(event);

    if (reply === null) return empty(200); // the owner is answering this customer
    return Response.json({ method: 'sendMessage', chat_id: chat.id, text: reply });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    // Telegram will send this message again; do not keep it twice.
    if (exchange) await db('messages').where(exchange).del().catch(() => {});
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return empty(500); // Telegram will retry
  }
});
