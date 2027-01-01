/** What Telegram reports besides messages to the bot: connected accounts, their chats, and pressed buttons. */
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { findOrCreateContact, findOrCreateConversation } from '../lib/channels.js';
import { reportProblem } from '../lib/alerts.js';
import { later } from '../lib/later.js';
import { isUuid } from '../lib/tenant.js';
import { telegramFile, telegramText } from '../lib/telegramText.js';
import { telegramVisitor } from '../lib/visitor.js';
import * as webhookAuth from '../lib/webhookAuth.js';
import { acceptMessage, answerSoon, markDue } from './answerSoon.js';
import { pauseEnd } from './assistant.js';
import { bookingButtons, bookingText, decideBooking } from './bookings.js';
import { clearDraft, isDraftMode } from './drafts.js';
import { answerWaitingCustomer, sendDraft } from './inbox.js';
import { changeOrder, findOrder, ORDER_ACTIONS, orderButtons, orderText } from './orders.js';
import { cutText } from './ownerAlerts.js';
import * as telegram from './telegram.js';
import { aboutOf } from './telegramAbout.js';
import { findByConnection, isActive, saveConnection } from './telegramAccounts.js';
import { handleShopButton, isShopButton } from './telegramShop.js';

const CHANNEL = 'telegram_business';

const senderName = (from) => [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Telegram Contact';

const findConversation = (business, chatId) => db('conversations')
  .where({ business_id: business.id, channel: CHANNEL, external_chat_id: String(chatId) })
  .whereNot({ status: 'closed' }).orderBy('created_at', 'desc').first();

/** The owner wrote from their Telegram app. */
async function storeOwnersMessage(business, botId, message, text) {
  // Without a conversation, the owner is writing to someone who is not a
  // customer here, such as a friend. That is nobody's business.
  const conv = await findConversation(business, message.chat.id);
  if (!conv) return;
  const known = { conversation_id: conv.id, external_id: String(message.message_id) };
  if (await db('messages').where(known).first('id')) return;
  await db('messages').insert({ ...known, role: 'owner', content: text, attachment: telegramFile(message, botId) });
  await clearDraft(conv.id);
  await db('conversations').where({ id: conv.id }).update({
    updated_at: new Date(), handoff_at: null, handoff_reason: null,
    ...(!isDraftMode(business, CHANNEL) && { ai_paused_until: pauseEnd() }),
  });
}

async function storeCustomersMessage(business, account, message, text) {
  const about = await aboutOf(business.id, message);
  const { from, chat } = message;
  const { customerId, leadId } = await findOrCreateContact({
    businessId: business.id,
    channel: 'telegram', // the same person as in a chat with the bot
    externalId: String(from.id),
    name: senderName(from),
    notes: from.username ? `Telegram handle: @${from.username}` : null,
    interest: text.substring(0, 160),
    captureLead: business.ai_can_capture_leads,
  });
  const conversationId = await findOrCreateConversation({
    businessId: business.id, channel: CHANNEL, chatId: String(chat.id), customerId, leadId, title: text.substring(0, 80),
  });
  const known = { conversation_id: conversationId, external_id: String(message.message_id) };
  await db('messages').where(known).del(); // from an attempt that was cut short
  const [stored] = await db('messages').insert({ ...known, role: 'user', content: text, about, attachment: telegramFile(message, account.bot_id) }).returning('id');
  await clearDraft(conversationId);
  await db('conversations').where({ id: conversationId }).update({ updated_at: new Date(), telegram_account_id: account.id });
  await db('analytics_events').insert({
    business_id: business.id,
    event_type: 'customer_inquiry',
    event_data: JSON.stringify({ channel: CHANNEL, conversation_id: conversationId }),
  });
  return { conversationId, messageId: stored.id };
}

/** Resolves to "busy" when Telegram should send the update again later. */
export async function handleBusinessMessage(business, botId, updateId, message) {
  const text = telegramText(message);
  if (text === null || !Number.isSafeInteger(message.from?.id) || message.chat?.type !== 'private') return null;
  if (message.sender_business_bot || message.from.is_bot) return null; // our own answers come back here too
  const account = await findByConnection(business.id, botId, message.business_connection_id);
  if (account === 'busy') return 'busy';
  if (!isActive(account)) return null;
  if (String(message.from.id) === account.user_id) {
    await storeOwnersMessage(business, botId, message, text);
    return null;
  }

  const event = { channel: 'telegram', scope: botId === telegram.PLATFORM_BOT_ID ? `bot:${botId}` : business.id, eventId: updateId, businessId: business.id };
  const state = await webhookAuth.claimEvent(event);
  if (state !== 'claimed') return state === 'busy' ? 'busy' : null;
  try {
    const { conversationId, messageId } = await storeCustomersMessage(business, account, message, text);
    await acceptMessage(event, conversationId, messageId);
    later(() => answerSoon(conversationId, messageId, { type: CHANNEL, visitor: telegramVisitor(message.from.id, business.id) }));
  } catch (err) {
    await webhookAuth.releaseEvent(event).catch(() => {});
    throw err;
  }
  return null;
}

export async function handleEditedMessage(business, botId, message) {
  const text = telegramText(message);
  const conv = text !== null && message.chat && await findConversation(business, message.chat.id);
  if (!conv || !isActive(await findByConnection(business.id, botId, message.business_connection_id))) return;
  const [edited] = await db('messages').where({ conversation_id: conv.id, external_id: String(message.message_id) })
    .whereNot({ content: text }).update({ content: text }).returning(['id', 'role']);
  if (edited?.role !== 'user') return;
  // The draft may answer what no longer stands there.
  await clearDraft(conv.id, edited.id);
  await markDue(conv.id, edited.id);
  later(() => answerSoon(conv.id, edited.id, { type: CHANNEL, visitor: telegramVisitor(message.from.id, business.id) }));
}

/** What people delete in Telegram is deleted here too. */
export async function handleDeletedMessages(business, { chat, message_ids: ids }) {
  const conv = chat && Array.isArray(ids) && await findConversation(business, chat.id);
  if (!conv) return;
  const deleted = await db('messages').where({ conversation_id: conv.id }).whereIn('external_id', ids.map(String)).del().returning('id');
  for (const { id } of deleted) await clearDraft(conv.id, id);
}

export const handleConnection = (business, botId, connection) => (
  Number.isSafeInteger(connection?.user?.id) && typeof connection.id === 'string' ? saveConnection(business.id, botId, connection) : null
);

export const ORDER_BUTTON = /^o:(\w+):([0-9a-f-]{36})(?::([0-9a-z]{1,11}))?$/;

/** The owner pressed "Confirm", "Paid" or the like under an order. */
async function handleOrderButton(business, botId, query) {
  const answer = (text, isProblem = false) => telegram.callBot(business.id, botId, 'answerCallbackQuery', { callback_query_id: query.id, text: text.slice(0, 200), show_alert: isProblem });
  const [, action, orderId, version] = query.data.match(ORDER_BUTTON); // the version is how the order was when the button was made
  if (!isUuid(orderId) || !ORDER_ACTIONS.includes(action) || !business.owner_chat_id || String(query.from?.id) !== business.owner_chat_id) {
    await answer('This button does not work any more.', true);
    return;
  }
  try {
    const { warning } = await changeOrder(business, orderId, action, { seen: version ? new Date(parseInt(version, 36)) : null });
    await answer(warning || 'Done', !!warning);
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    await answer(err.message, true);
  }
  // The message always shows how the order is now, also when it was changed on the site.
  const order = await findOrder(business.id, orderId);
  if (!order || !query.message) return;
  const place = { chat_id: query.message.chat.id, message_id: query.message.message_id, reply_markup: { inline_keyboard: orderButtons(order) } };
  const text = orderText(order, business);
  if (!query.message.caption) await telegram.callBot(business.id, botId, 'editMessageText', { ...place, text });
  else await telegram.callBot(business.id, botId, 'editMessageCaption', { ...place, caption: cutText(text, 1024) });
}

export const BOOKING_BUTTON = /^b:(confirm|cancel):([0-9a-f-]{36})$/;

/** The owner pressed "Confirm" or "Cancel" under an appointment. */
async function handleBookingButton(business, botId, query) {
  const answer = (text, isProblem = false) => telegram.callBot(business.id, botId, 'answerCallbackQuery', { callback_query_id: query.id, text: text.slice(0, 200), show_alert: isProblem });
  const [, action, id] = query.data.match(BOOKING_BUTTON);
  if (!isUuid(id) || !business.owner_chat_id || String(query.from?.id) !== business.owner_chat_id) {
    await answer('This button does not work any more.', true);
    return;
  }
  try {
    const { warning } = await decideBooking(business, id, action);
    await answer(warning || 'Done', !!warning);
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    await answer(err.message, true);
  }
  const booking = await db('appointments').where({ id, business_id: business.id }).first();
  if (!booking || !query.message) return;
  await telegram.callBot(business.id, botId, 'editMessageText', {
    chat_id: query.message.chat.id, message_id: query.message.message_id, text: bookingText(booking), reply_markup: { inline_keyboard: bookingButtons(booking) },
  });
}

/** A customer pressed a button of the shop, or the owner "Send" or "Skip" under a draft. */
export async function handleButton(business, botId, query) {
  if (ORDER_BUTTON.test(query.data)) return handleOrderButton(business, botId, query);
  if (BOOKING_BUTTON.test(query.data)) return handleBookingButton(business, botId, query);
  if (/^report:/.test(query.data)) return stopReports(business, botId, query);
  if (business.id && botId !== telegram.PLATFORM_BOT_ID && isShopButton(query)) return handleShopButton(business, botId, query);
  return handleDraftButton(business, botId, query);
}

/** "Stop these reports" under the weekly report. */
async function stopReports(business, botId, query) {
  const isMine = business.id === query.data.slice('report:'.length) && business.owner_chat_id === String(query.from?.id);
  if (isMine) await db('businesses').where({ id: business.id }).update({ weekly_report: false });
  await telegram.callBot(business.id, botId, 'answerCallbackQuery', {
    callback_query_id: query.id, text: isMine ? 'No more weekly reports. You can turn them on again under Settings.' : 'This button does not work any more.', show_alert: true,
  });
}

/** "Let the AI answer" under an alert. */
async function resumeAi(business, conversationId) {
  const [conv] = await db('conversations').where({ id: conversationId, business_id: business.id, is_public: true })
    .update({ ai_paused_until: null }).returning('*');
  if (!conv) return 'This chat was deleted.';
  later(() => answerWaitingCustomer(conv).catch((err) => {
    if (err instanceof UserError) console.warn(`Not answered in conversation ${conv.id}: ${err.message}`);
    else reportProblem('Answer after a pause', err);
  }));
  return 'The AI answers this customer again.';
}

async function handleDraftButton(business, botId, query) {
  const answer = (text, isProblem = false) => telegram.callBot(business.id, botId, 'answerCallbackQuery', { callback_query_id: query.id, text: text.slice(0, 200), show_alert: isProblem });
  const [, action, messageId] = String(query.data).match(/^(send|skip|resume):([0-9a-f-]{36})$/) || [];
  if (!isUuid(messageId) || !business.owner_chat_id || String(query.from?.id) !== business.owner_chat_id) {
    await answer('This button does not work any more.', true);
    return;
  }
  if (action === 'resume') {
    await answer(await resumeAi(business, messageId));
    return;
  }

  let result = 'Skipped. The customer has no answer yet.';
  try {
    const conv = await db('conversations').where({ business_id: business.id, ai_draft_for: messageId }).first();
    if (action === 'send') {
      const { warning } = await sendDraft(conv || { id: null }, messageId);
      result = warning || '✓ Sent';
    } else if (conv) {
      await clearDraft(conv.id, messageId);
    }
  } catch (err) {
    if (!(err instanceof UserError)) throw err;
    await answer(err.message, true);
    return;
  }
  await answer(result);
  const { text, caption } = query.message || {};
  const place = { chat_id: query.message?.chat.id, message_id: query.message?.message_id };
  if (text) await telegram.callBot(business.id, botId, 'editMessageText', { ...place, text: telegram.fit(`${text}\n\n${result}`) });
  else if (caption && telegram.canBeCaption(`${caption}\n\n${result}`)) await telegram.callBot(business.id, botId, 'editMessageCaption', { ...place, caption: `${caption}\n\n${result}` });
}
