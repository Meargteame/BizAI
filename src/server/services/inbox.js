/** Everything that is written to a customer after the first answer: by the owner, or by the AI later. */
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { loadHistory } from './ai.js';
import { answerCustomer, findOutdatedAmounts, pauseEnd } from './assistant.js';
import { isDraftMode, clearDraft, restoreDraft } from './drafts.js';
import { checkPhoto, keepPhoto } from './messagePhotos.js';
import * as telegram from './telegram.js';
import { findAccountProblem } from './telegramAccounts.js';
import { extrasFor } from './telegramShop.js';
import * as whatsapp from './whatsapp.js';

export const MAX_REPLY_LENGTH = 4000; // Telegram accepts 4096

const HISTORY = 17; // the customer's last message and what came before it

const notConfirmed = (app) => `${app} did not confirm this message, so it may or may not have arrived. Check with the customer before sending it again.`;

export const lastMessage = (conversationId) => db('messages')
  .where({ conversation_id: conversationId }).orderBy('created_at', 'desc').first('id', 'role');

/** Why the owner cannot write to this customer, or null when they can. */
export async function findReplyProblem(conv) {
  if (!conv.is_public) return 'This is not a customer conversation.';
  if (conv.channel === 'web_widget') return null;
  if (['telegram', 'telegram_business'].includes(conv.channel)) {
    if (!conv.external_chat_id) return 'This conversation is a test or was saved before replies were possible.';
    const { problem = null, account = null } = conv.channel === 'telegram_business' ? await findAccountProblem(conv) : {};
    if (problem) return problem;
    return await telegram.tokenFor(conv.business_id, account?.bot_id) ? null : 'Connect your Telegram bot under Integrations to reply here.';
  }
  if (conv.channel === 'whatsapp') return whatsapp.findProblem(conv);
  return 'Sellumi.ai cannot send messages on this channel yet.';
}

/** Sends a text and stores it. An answer of the AI can get a picture and buttons. Throws a UserError when it was certainly not sent. */
export async function sendToCustomer(conv, role, text) {
  let confirmed = true; // the chat page fetches new messages itself
  let externalId = null;
  const { image_url: imageUrl, ...extras } = role === 'assistant' ? await extrasFor(conv, text) : {};
  let withPhoto = false;
  if (conv.channel === 'telegram') {
    ({ confirmed, withPhoto } = await telegram.sendMessage(conv.business_id, conv.external_chat_id, text, extras));
  } else if (conv.channel === 'telegram_business') {
    const { problem, account } = await findAccountProblem(conv);
    if (problem) throw new UserError(409, problem);
    ({ confirmed, withPhoto } = await telegram.sendMessage(conv.business_id, conv.external_chat_id, text, { ...extras, account }));
  } else if (conv.channel === 'whatsapp') {
    externalId = await whatsapp.sendMessage(conv.external_chat_id, text);
    confirmed = !!externalId;
  }
  const [message] = await db('messages')
    .insert({ conversation_id: conv.id, role, content: text, external_id: externalId, image_url: withPhoto ? imageUrl : null, delivery: confirmed ? null : 'unconfirmed' })
    .returning('*');
  await db('conversations').where({ id: conv.id }).update({ updated_at: new Date() });
  return { message, warning: confirmed ? null : notConfirmed(conv.channel === 'whatsapp' ? 'WhatsApp' : 'Telegram') };
}

/** A photo of the owner, with a text that may be empty. Like sendToCustomer(). */
async function sendPhotoToCustomer(conv, bytes, text) {
  let confirmed = true; // the chat page fetches new messages itself
  let externalId = null;
  if (conv.channel === 'whatsapp') {
    externalId = await whatsapp.sendPhoto(conv.external_chat_id, bytes, text);
    confirmed = !!externalId;
  } else if (conv.channel !== 'web_widget') {
    const { problem = null, account = null } = conv.channel === 'telegram_business' ? await findAccountProblem(conv) : {};
    if (problem) throw new UserError(409, problem);
    ({ confirmed } = await telegram.sendPhoto(conv.business_id, conv.external_chat_id, bytes, text, { account }));
  }
  const message = await db.transaction(async (trx) => {
    const [{ id }] = await trx('messages').insert({
      conversation_id: conv.id, role: 'owner', content: `[Photo]${text ? ` ${text}` : ''}`, external_id: externalId, delivery: confirmed ? null : 'unconfirmed',
    }).returning('id');
    await trx('conversations').where({ id: conv.id }).update({ updated_at: new Date() });
    return keepPhoto(trx, conv.business_id, id, bytes);
  });
  return { message, warning: confirmed ? null : notConfirmed(conv.channel === 'whatsapp' ? 'WhatsApp' : 'Telegram') };
}

const MAX_CAPTION = 1000; // Telegram accepts 1024

function checkLength(text) {
  if (!text) throw new UserError(422, 'Write a message first');
  if (text.length > MAX_REPLY_LENGTH) throw new UserError(422, `Message is too long (max ${MAX_REPLY_LENGTH} characters)`);
}

/** Nobody has to take over this conversation any more. */
export const markHandled = (conversationId) => db('conversations').where({ id: conversationId }).update({ handoff_at: null, handoff_reason: null, owner_alerted_at: null });

/** A message from the owner, or a `photo` with or without a text. The AI stays quiet afterwards, unless it only writes drafts here. */
export async function sendReply(business, conv, content, { photo = null } = {}) {
  const text = typeof content === 'string' ? content.trim() : '';
  if (photo) {
    if (text.length > MAX_CAPTION) throw new UserError(422, `With a photo, a message has at most ${MAX_CAPTION} characters. Send the text on its own.`);
    await checkPhoto(business.id, photo);
  } else checkLength(text);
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
    const sent = photo ? await sendPhotoToCustomer(conv, photo, text) : await sendToCustomer(conv, 'owner', text);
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

  const unchanged = text === conv.ai_draft.trim();
  if (unchanged) {
    // The owner may have changed a price since. They were shown the warnings.
    const wrong = (await findOutdatedAmounts(conv.business_id, conv.id, await loadHistory(conv.id, HISTORY), text))
      .filter((amount) => !conv.ai_draft_warnings?.includes(amount));
    if (wrong.length) throw new UserError(409, `The prices in this draft have changed: ${wrong.join(', ')}. Change the text in Sellumi.ai before sending it.`);
  }

  if (!(await clearDraft(conv.id, messageId))) throw outdated;
  try {
    const sent = await sendToCustomer(conv, unchanged ? 'assistant' : 'owner', text);
    await markHandled(conv.id);
    return sent;
  } catch (err) {
    // After any other error the customer may have it already, and a draft that
    // is put back would be sent twice: Telegram repeats the press of a button.
    if (err instanceof UserError) await restoreDraft(conv);
    throw err;
  }
}

/**
 * Lets the AI answer the customer's last message, if nobody has yet. With
 * `notices`, they are told when it cannot. Someone who has been waiting is not:
 * they get a real answer or stay marked as needing a reply.
 */
export async function answerWaitingCustomer(conv, { type = 'resumed_chat', visitor = null, notices = false } = {}) {
  const waiting = await lastMessage(conv.id);
  if (waiting?.role !== 'user' || await findReplyProblem(conv)) return;

  const history = await loadHistory(conv.id, HISTORY);
  const { content: text, about } = history.pop();
  const business = await db('businesses').where({ id: conv.business_id }).first();
  const answer = await answerCustomer({
    business, conversationId: conv.id, channel: conv.channel, messageId: waiting.id, history, text, about, type, visitor,
  });
  if (answer.content === null || (answer.status !== 'ok' && !notices) || (await lastMessage(conv.id))?.id !== waiting.id) return;
  await sendToCustomer(conv, answer.role, telegram.fit(answer.content));
}
