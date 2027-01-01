import config from '#server/config.js';
import db from '#server/db/connection.js';
import { empty, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { isUuid } from '#server/lib/tenant.js';
import { findOrCreateContact, findOrCreateConversation } from '#server/lib/channels.js';
import { telegramVisitor } from '#server/lib/visitor.js';
import { loadHistory } from '#server/services/ai.js';
import { continueInTelegram, PAYLOAD } from '#server/services/continueChat.js';
import { lookForForgotten } from '#server/services/answerSoon.js';
import { answerCustomer } from '#server/services/assistant.js';
import { acceptAlertLink } from '#server/services/ownerAlerts.js';
import { handleOwnerReply } from '#server/services/ownerReplies.js';
import { liveText } from '#server/services/liveText.js';
import * as telegram from '#server/services/telegram.js';
import { aboutOf, findProduct, rememberVisit, takeVisit } from '#server/services/telegramAbout.js';
import * as channels from '#server/services/telegramChannels.js';
import { handleInlineQuery } from '#server/services/telegramInline.js';
import { askAbout, extrasFor, shopButtons } from '#server/services/telegramShop.js';
import * as updates from '#server/services/telegramUpdates.js';
import { telegramFile, telegramText } from '#server/lib/telegramText.js';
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
    if (update.inline_query) await handleInlineQuery(business, botId, update.inline_query);
    if (update.my_chat_member) await channels.handleMembership(business, botId, update.my_chat_member);
    if (update.channel_post) await channels.handlePost(botId, update.channel_post);
    if (update.edited_channel_post) await channels.handlePost(botId, update.edited_channel_post, { edited: true });
    if (update.callback_query) await updates.handleButton(business, botId, update.callback_query);
    return empty(200);
  } catch (err) {
    reportProblem('Telegram webhook', err);
    return empty(500); // Telegram will retry
  }
}

/** What the bot says when someone opens it, or opens it through a link from Sellumi. */
async function welcome(business, botId, payload, message) {
  if (payload?.startsWith('alerts_') && botId) {
    const text = await acceptAlertLink(business.id, botId, payload, message)
      ? `Done! I will tell you here when a customer of ${business.name} needs you or an answer waits for your OK.`
      : 'This link does not work any more. Make a new one in Sellumi under Integrations.';
    return { text };
  }
  // "Manage bot" above a chat in the owner's own account
  if (payload?.startsWith('bizChat')) return { text: `Your chats are at ${config.publicUrl}/conversations` };
  // "Go on in Telegram" on the chat page
  const chatId = payload?.match(PAYLOAD)?.[1];
  if (chatId && botId && message.chat.type === 'private' && await continueInTelegram(business, message.from, chatId)) {
    return { text: `We can go on here. ${business.name} sees your chat from the website too.`, reply_markup: shopButtons(business) };
  }
  // "Ask the shop" under a product that someone shared, see telegramInline.js
  const productId = payload?.match(/^p_([0-9a-f-]{36})$/)?.[1];
  const product = productId ? await findProduct(business.id, productId) : null;
  if (product) await rememberVisit(business.id, message.from.id, product.id);
  return {
    text: `Welcome to ${business.name}! ${product ? askAbout(product) : 'Write your question here.'}`,
    ...(botId && message.chat.type === 'private' && { reply_markup: shopButtons(business, product) }),
  };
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
  lookForForgotten();
  if (!update.message) return handleOther(businessId, botId, update);
  if (botId && String(update.message.via_bot?.id) === botId) return empty(200); // a product someone shared here, not a question
  const text = telegramText(update.message);
  if (text === null || !update.message.chat) {
    return empty(200); // authentic, but nothing written
  }
  const senderId = update.message.from?.id;
  if (!Number.isSafeInteger(senderId)) return empty(200); // no identifiable person

  let claim = null;
  let exchange = null;
  let live = null; // what a private chat sees while the answer is being written
  try {
    // A bot that was disconnected or replaced must not go on answering.
    if (botId && !(await telegram.isConnectedBot(businessId, botId))) return empty(401);

    const { chat, from } = update.message;
    const business = await db('businesses').where({ id: businessId }).first();
    if (!business) return empty(401);

    const answered = await handleOwnerReply(botId, update.update_id, update.message);
    if (answered) return empty(answered === 'busy' ? 503 : 200);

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
        ...await welcome(business, botId, start[1], update.message),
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
    const visited = await takeVisit(business.id, senderId);
    const about = await aboutOf(business.id, update.message) || visited;
    const [asked] = await db('messages').insert({ ...exchange, role: 'user', content: text, about, attachment: telegramFile(update.message, botId) }).returning('id');
    await db('conversations').where({ id: conversationId, business_id: business.id }).update({ updated_at: new Date() });

    if (botId && chat.type === 'private') live = liveText(await telegram.draftSender(business.id, botId, chat.id, update.update_id || 1));
    const answer = await answerCustomer({
      business, conversationId, channel: 'telegram', messageId: asked.id, history, text, about,
      type: 'telegram_webhook', visitor: telegramVisitor(senderId, business.id), onText: live?.show,
    });
    // Store exactly what is sent.
    const reply = answer.content === null ? null : telegram.fit(answer.content);
    await live?.end(reply);
    const { photos = [], image_url, reply_markup } = botId && answer.role === 'assistant'
      ? await extrasFor({ id: conversationId, business_id: business.id, channel: 'telegram', external_chat_id: String(chat.id) }, reply) : {};
    if (reply !== null) await db('messages').insert({ ...exchange, role: answer.role, content: reply });

    await db('analytics_events').insert({
      business_id: business.id,
      event_type: 'customer_inquiry',
      event_data: JSON.stringify({ channel: 'telegram', chat_id: chat.id, conversation_id: conversationId }),
    });
    await webhookAuth.completeEvent(event);

    if (reply === null) return empty(200); // a person decides what this customer is told
    // Telegram does not tell whether it could load a photo from an answer to
    // this request, so that needs a call. Without it, the text goes out alone.
    const sent = photos.length > 0
      && await telegram.sendPictures(await telegram.tokenFor(business.id, botId), { chat_id: chat.id, reply_markup }, photos, reply);
    if (sent) { // not confirmed: it may have arrived, and must not come twice
      await db('messages').where({ ...exchange, role: 'assistant' }).update({ image_url, delivery: sent.confirmed ? null : 'unconfirmed' })
        .catch((err) => reportProblem('Telegram webhook', err));
      if (sent.textSent) return empty(200);
    }
    return Response.json({ method: 'sendMessage', chat_id: chat.id, text: reply, reply_markup });
  } catch (err) {
    await live?.end();
    reportProblem('Telegram webhook', err);
    // Telegram will send this message again; do not keep it twice.
    if (exchange) await db('messages').where(exchange).del().catch(() => {});
    if (claim) await webhookAuth.releaseEvent(claim).catch(() => {});
    return empty(500); // Telegram will retry
  }
});
