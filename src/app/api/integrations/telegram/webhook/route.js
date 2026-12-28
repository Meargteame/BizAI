import config from '#server/config.js';
import db from '#server/db/connection.js';
import { empty, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { isUuid } from '#server/lib/tenant.js';
import { findOrCreateContact, findOrCreateConversation } from '#server/lib/channels.js';
import { telegramVisitor } from '#server/lib/visitor.js';
import { loadHistory } from '#server/services/ai.js';
import { answerCustomer } from '#server/services/assistant.js';
import { acceptAlertLink } from '#server/services/ownerAlerts.js';
import * as telegram from '#server/services/telegram.js';
import * as updates from '#server/services/telegramUpdates.js';
import { telegramText } from '#server/lib/telegramText.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';

/** Everything but messages to the bot itself. Only bots connected under Integrations send these. */
async function handleOther(businessId, botId, update) {
  if (!botId) return empty(200);
  try {
    if (!(await telegram.isConnectedBot(businessId, botId))) return empty(401);
    const business = await db('businesses').where({ id: businessId }).first();
    if (update.business_connection) await updates.handleConnection(business, botId, update.business_connection);
    if (update.business_message) {
      const result = await updates.handleBusinessMessage(business, botId, update.update_id, update.business_message);
      if (result === 'busy') return empty(503);
    }
    if (update.edited_business_message) await updates.handleEditedMessage(business, botId, update.edited_business_message);
    if (update.deleted_business_messages) await updates.handleDeletedMessages(business, update.deleted_business_messages);
    if (update.callback_query) await updates.handleButton(business, update.callback_query);
    return empty(200);
  } catch (err) {
    reportProblem('Telegram webhook', err);
    return empty(500); // Telegram will retry
  }
}

/** What the bot says when someone opens it, or opens it through a link from BizAI. */
async function welcome(business, botId, payload, message) {
  if (payload?.startsWith('alerts_') && botId) {
    return await acceptAlertLink(business.id, botId, payload, message)
      ? `Done! I will tell you here when a customer of ${business.name} needs you or an answer waits for your OK.`
      : 'This link does not work any more. Make a new one in BizAI under Integrations.';
  }
  // "Manage bot" above a chat in the owner's own account
  if (payload?.startsWith('bizChat')) return `Your chats are at ${config.publicUrl}/conversations`;
  return `Welcome to ${business.name}! Write your question here.\n\nእንኳን ወደ ${business.name} በደህና መጡ! ጥያቄዎን እዚህ ይጻፉ።`;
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
  if (!update.message) return handleOther(businessId, botId, update);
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
    const start = text.match(/^\/start(?:@\w+)?(?:\s+(\S+))?\s*$|^\/start\s/);
    if (start) {
      await webhookAuth.completeEvent(event);
      return Response.json({
        method: 'sendMessage',
        chat_id: chat.id,
        text: await welcome(business, botId, start[1], update.message),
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
    const [asked] = await db('messages').insert({ ...exchange, role: 'user', content: text }).returning('id');
    await db('conversations').where({ id: conversationId, business_id: business.id }).update({ updated_at: new Date() });

    const answer = await answerCustomer({
      business, conversationId, channel: 'telegram', messageId: asked.id, history, text,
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

    if (reply === null) return empty(200); // a person decides what this customer is told
    return Response.json({ method: 'sendMessage', chat_id: chat.id, text: reply });
  } catch (err) {
    reportProblem('Telegram webhook', err);
    // Telegram will send this message again; do not keep it twice.
    if (exchange) await db('messages').where(exchange).del().catch(() => {});
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return empty(500); // Telegram will retry
  }
});
