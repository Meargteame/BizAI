import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { reportProblem } from '../lib/alerts.js';
import { later } from '../lib/later.js';
import { telegramVisitor, whatsappVisitor } from '../lib/visitor.js';
import { completeEvent } from '../lib/webhookAuth.js';
import { withAbout } from './ai.js';
import { ANSWER_TIMEOUT_MS } from './assistant.js';
import { answerWaitingCustomer, lastMessage } from './inbox.js';
import { alertWaiting } from './ownerAlerts.js';

const DUE_SECONDS = 60 + (config.answerDelayMs + ANSWER_TIMEOUT_MS) / 1000;
const TOO_LATE_MINUTES = 60; // an answer after that would surprise the customer, so the owner decides
const LOOK_EVERY_MS = 30 * 1000;
const AT_ONCE = 5;

/**
 * Notes that answerSoon() will answer this message, if it is the last one. The
 * answer is written after the webhook's response, so a server that stops in
 * between would forget it: the channel does not send it again.
 */
export const markDue = (conversationId, messageId, trx = db) => trx('conversations').where({ id: conversationId })
  .whereRaw('?::uuid = (select m.id from messages m where m.conversation_id = conversations.id order by m.created_at desc limit 1)', [messageId])
  .update({ answer_due_for: messageId, answer_due_at: trx.raw('now() + make_interval(secs => ?)', [DUE_SECONDS]) });

/** Both at once: a message is either sent again by the channel or due here, so it is never answered twice. */
export const acceptMessage = (event, conversationId, messageId) => db.transaction(async (trx) => {
  await markDue(conversationId, messageId, trx);
  await completeEvent(event, trx);
});

const NOT_DUE = { answer_due_for: null, answer_due_at: null };

/**
 * People often send a question in several short messages. Waiting a moment
 * gives them one answer, to all of it: only the last message goes on.
 * `options` are those of answerWaitingCustomer.
 */
export async function answerSoon(conversationId, messageId, options) {
  try {
    await new Promise((resolve) => { setTimeout(resolve, config.answerDelayMs); });
    if ((await lastMessage(conversationId))?.id !== messageId) return;
    const conv = await db('conversations').where({ id: conversationId }).first();
    await answerWaitingCustomer(conv, options);
  } catch (err) {
    // The conversation stays marked as needing a reply.
    if (err instanceof UserError) console.warn(`Not answered in conversation ${conversationId}: ${err.message}`);
    else reportProblem(`Answer on ${options.type}`, err);
  } finally {
    await db('conversations').where({ id: conversationId, answer_due_for: messageId }).update(NOT_DUE)
      .catch((err) => reportProblem(`Answer on ${options.type}`, err));
  }
}

/** The same options as in the webhook that stored the message. */
function optionsFor({ channel, business_id: businessId, external_chat_id: chatId }) {
  if (channel === 'whatsapp') return { type: channel, visitor: whatsappVisitor(chatId.slice(chatId.indexOf(':') + 1), businessId), notices: true };
  return { type: channel, visitor: telegramVisitor(chatId, businessId) };
}

async function answerForgotten(conv) {
  const message = await db('messages').where({ conversation_id: conv.id }).orderBy('created_at', 'desc')
    .first('id', 'content', 'about', db.raw('created_at < now() - make_interval(mins => ?) as is_old', [TOO_LATE_MINUTES]));
  if (message?.id !== conv.answer_due_for) return;
  if (!message.is_old) {
    await answerWaitingCustomer(conv, optionsFor(conv));
    return;
  }
  const business = await db('businesses').where({ id: conv.business_id }).first();
  await alertWaiting(business, conv.id, { question: withAbout(message), reason: 'was interrupted and has not answered' });
}

/** Answers what a stopped server has left behind, of all shops. Each message gets one more attempt. */
export async function answerAllForgotten() {
  const claimed = await db.transaction(async (trx) => {
    const rows = await trx('conversations').where('answer_due_at', '<', trx.fn.now()).orderBy('answer_due_at').limit(AT_ONCE).forUpdate().skipLocked();
    if (rows.length) await trx('conversations').whereIn('id', rows.map((r) => r.id)).update(NOT_DUE);
    return rows;
  });
  await Promise.all(claimed.map((conv) => answerForgotten(conv).catch((err) => {
    if (err instanceof UserError) console.warn(`Not answered in conversation ${conv.id}: ${err.message}`);
    else reportProblem('Answer after a restart', err);
  })));
}

let lookedAt = -Infinity;

/** Call it in requests that come in often. There is no timer: hosts such as Vercel stop servers between requests. */
export function lookForForgotten() {
  if (performance.now() - lookedAt < LOOK_EVERY_MS) return;
  lookedAt = performance.now();
  later(() => answerAllForgotten().catch((err) => reportProblem('Answer after a restart', err)));
}
