import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { reportProblem } from '../lib/alerts.js';
import { answerWaitingCustomer, lastMessage } from './inbox.js';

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
  }
}
