/** Everything that is written to a customer after the first answer: by the owner, or by the AI later. */
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { loadHistory } from './ai.js';
import { answerCustomer, pauseEnd } from './assistant.js';
import { isDraftMode, clearDraft, restoreDraft } from './drafts.js';
import * as telegram from './telegram.js';
import { findAccountProblem } from './telegramAccounts.js';

export const MAX_REPLY_LENGTH = 4000; // Telegram accepts 4096

const NOT_CONFIRMED = 'Telegram did not confirm this message, so it may or may not have arrived. Check Telegram before sending it again.';

export const lastMessage = (conversationId) => db('messages')
  .where({ conversation_id: conversationId }).orderBy('created_at', 'desc').first('id', 'role');

/** Why the owner cannot write to this customer, or null when they can. */
export async function findReplyProblem(conv) {
  if (!conv.is_public) return 'This is not a customer conversation.';
  if (conv.channel === 'web_widget') return null;
  if (['telegram', 'telegram_business'].includes(conv.channel)) {
    if (!conv.external_chat_id) return 'This conversation is a test or was saved before replies were possible.';
    const bot = await telegram.getConnection(conv.business_id);
    if (!bot?.token) return 'Connect your Telegram bot under Integrations to reply here.';
    return conv.channel === 'telegram' ? null : (await findAccountProblem(conv)).problem;
  }
  return 'BizAI cannot send messages on this channel yet.';
}

/** Sends a text and stores it. Throws a UserError when it was certainly not sent. */
export async function sendToCustomer(conv, role, text) {
  let confirmed = true; // the chat page fetches new messages itself
  if (conv.channel === 'telegram') {
    confirmed = await telegram.sendMessage(conv.business_id, conv.external_chat_id, text);
  } else if (conv.channel === 'telegram_business') {
    const { problem, account } = await findAccountProblem(conv);
    if (problem) throw new UserError(409, problem);
    confirmed = await telegram.sendMessage(conv.business_id, conv.external_chat_id, text, account.connection_id);
  }
  const [message] = await db('messages')
    .insert({ conversation_id: conv.id, role, content: text, delivery: confirmed ? null : 'unconfirmed' })
    .returning('*');
  await db('conversations').where({ id: conv.id }).update({ updated_at: new Date() });
  return { message, warning: confirmed ? null : NOT_CONFIRMED };
}

function checkLength(text) {
  if (!text) throw new UserError(422, 'Write a message first');
  if (text.length > MAX_REPLY_LENGTH) throw new UserError(422, `Message is too long (max ${MAX_REPLY_LENGTH} characters)`);
}

/** Nobody has to take over this conversation any more. */
export const markHandled = (conversationId) => db('conversations').where({ id: conversationId }).update({ handoff_at: null, handoff_reason: null });

/** A message from the owner. The AI stays quiet afterwards, unless it only writes drafts here. */
export async function sendReply(business, conv, content) {
  const text = typeof content === 'string' ? content.trim() : '';
  checkLength(text);
  const problem = await findReplyProblem(conv);
  if (problem) throw new UserError(409, problem);

  const row = () => db('conversations').where({ id: conv.id, business_id: business.id });
  let { ai_paused_until } = conv;
  const pauses = !isDraftMode(business, conv.channel);
  if (pauses) {
    // Pause first, so the AI cannot speak over the owner while this is sent.
    ai_paused_until = pauseEnd();
    await row().update({ ai_paused_until });
  }
  try {
    const sent = await sendToCustomer(conv, 'owner', text);
    await clearDraft(conv.id);
    await markHandled(conv.id);
    return { ...sent, ai_paused_until };
  } catch (err) {
    // Undo only our own pause, and not while a customer is waiting: the
    // pause may have held back the AI's answer to them.
    if (pauses && (await lastMessage(conv.id))?.role !== 'user') {
      await row().where({ ai_paused_until }).update({ ai_paused_until: conv.ai_paused_until });
    }
    throw err;
  }
}

/**
 * Sends the AI's draft for `messageId`, or `content` when the owner changed it.
 * `conv` must have been read before. Two approvals at once send it only once.
 */
export async function sendDraft(conv, messageId, content = conv.ai_draft) {
  const outdated = new UserError(409, 'This draft is out of date. The customer wrote again, or it has been answered already.');
  if (!messageId || conv.ai_draft_for !== messageId || (await lastMessage(conv.id))?.id !== messageId) throw outdated;
  const text = String(content).trim();
  checkLength(text);
  const problem = await findReplyProblem(conv);
  if (problem) throw new UserError(409, problem);

  if (!(await clearDraft(conv.id, messageId))) throw outdated;
  try {
    const sent = await sendToCustomer(conv, text === conv.ai_draft.trim() ? 'assistant' : 'owner', text);
    await markHandled(conv.id);
    return sent;
  } catch (err) {
    await restoreDraft(conv);
    throw err;
  }
}

/** Lets the AI answer the customer's last message, if nobody has yet. */
export async function answerWaitingCustomer(conv, { type = 'resumed_chat', visitor = null } = {}) {
  const waiting = await lastMessage(conv.id);
  if (waiting?.role !== 'user' || await findReplyProblem(conv)) return;

  const history = await loadHistory(conv.id, 17);
  const { content: text } = history.pop();
  const business = await db('businesses').where({ id: conv.business_id }).first();
  const answer = await answerCustomer({
    business, conversationId: conv.id, channel: conv.channel, messageId: waiting.id, history, text, type, visitor,
  });
  // A customer who has been waiting gets a real answer or stays marked as
  // needing a reply. An automatic notice now would only confuse them.
  if (answer.status !== 'ok' || (await lastMessage(conv.id))?.id !== waiting.id) return;
  await sendToCustomer(conv, 'assistant', telegram.fit(answer.content));
}
