/** What Telegram reports besides messages to the bot: connected accounts, their chats, and pressed buttons. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { findOrCreateContact, findOrCreateConversation } from '../lib/channels.js';
import { reportProblem } from '../lib/alerts.js';
import { later } from '../lib/later.js';
import { telegramText } from '../lib/telegramText.js';
import { telegramVisitor } from '../lib/visitor.js';
import * as webhookAuth from '../lib/webhookAuth.js';
import { pauseEnd } from './assistant.js';
import { clearDraft, isDraftMode } from './drafts.js';
import { answerWaitingCustomer, lastMessage, sendDraft } from './inbox.js';
import * as telegram from './telegram.js';
import { findByConnection, isActive, saveConnection } from './telegramAccounts.js';

const CHANNEL = 'telegram_business';

const senderName = (from) => [from.first_name, from.last_name].filter(Boolean).join(' ') || from.username || 'Telegram Contact';

const findConversation = (business, chatId) => db('conversations')
  .where({ business_id: business.id, channel: CHANNEL, external_chat_id: String(chatId) })
  .whereNot({ status: 'closed' }).orderBy('created_at', 'desc').first();

/**
 * People often send a question in several short messages. Waiting a moment
 * gives them one answer, to all of it: only the last message goes on.
 */
async function answerSoon(conversationId, messageId, visitor) {
  try {
    await new Promise((resolve) => { setTimeout(resolve, config.ownAccountDelayMs); });
    if ((await lastMessage(conversationId))?.id !== messageId) return;
    const conv = await db('conversations').where({ id: conversationId }).first();
    await answerWaitingCustomer(conv, { type: CHANNEL, visitor });
  } catch (err) {
    // The conversation stays marked as needing a reply.
    if (err instanceof UserError) console.warn(`Not answered in conversation ${conversationId}: ${err.message}`);
    else reportProblem('Answer in own Telegram account', err);
  }
}

/** The owner wrote from their Telegram app. */
async function storeOwnersMessage(business, message, text) {
  // Without a conversation, the owner is writing to someone who is not a
  // customer here, such as a friend. That is nobody's business.
  const conv = await findConversation(business, message.chat.id);
  if (!conv) return;
  const known = { conversation_id: conv.id, external_id: String(message.message_id) };
  if (await db('messages').where(known).first('id')) return;
  await db('messages').insert({ ...known, role: 'owner', content: text });
  await clearDraft(conv.id);
  await db('conversations').where({ id: conv.id }).update({
    updated_at: new Date(), handoff_at: null, handoff_reason: null,
    ...(!isDraftMode(business, CHANNEL) && { ai_paused_until: pauseEnd() }),
  });
}

async function storeCustomersMessage(business, account, message, text) {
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
  const [stored] = await db('messages').insert({ ...known, role: 'user', content: text }).returning('id');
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
  if (!isActive(account)) return null;
  if (String(message.from.id) === account.user_id) {
    await storeOwnersMessage(business, message, text);
    return null;
  }

  const event = { channel: 'telegram', scope: business.id, eventId: updateId, businessId: business.id };
  const state = await webhookAuth.claimEvent(event);
  if (state !== 'claimed') return state === 'busy' ? 'busy' : null;
  try {
    const { conversationId, messageId } = await storeCustomersMessage(business, account, message, text);
    await webhookAuth.completeEvent(event);
    later(() => answerSoon(conversationId, messageId, telegramVisitor(message.from.id, business.id)));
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
  later(() => answerSoon(conv.id, edited.id, telegramVisitor(message.from.id, business.id)));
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

/** The owner pressed "Send" or "Skip" under a draft in Telegram. */
export async function handleButton(business, query) {
  const answer = (text, isProblem = false) => telegram.callBot(business.id, 'answerCallbackQuery', { callback_query_id: query.id, text: text.slice(0, 200), show_alert: isProblem });
  const [, action, messageId] = String(query.data).match(/^(send|skip):([0-9a-f-]{36})$/) || [];
  if (!action || !business.owner_chat_id || String(query.from?.id) !== business.owner_chat_id) {
    await answer('This button does not work any more.', true);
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
  if (query.message?.text) {
    await telegram.callBot(business.id, 'editMessageText', {
      chat_id: query.message.chat.id, message_id: query.message.message_id, text: telegram.fit(`${query.message.text}\n\n${result}`),
    });
  }
}
