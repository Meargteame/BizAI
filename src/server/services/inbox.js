/** Replies from the owner's inbox. */
import db from '../db/connection.js';
import { loadHistory } from './ai.js';
import { answerCustomer } from './assistant.js';
import * as telegram from './telegram.js';

export const MAX_REPLY_LENGTH = 4000; // Telegram accepts 4096

export const lastMessage = (conversationId) => db('messages')
  .where({ conversation_id: conversationId }).orderBy('created_at', 'desc').first('role');

/** Lets the AI answer a question that came in while it was paused. */
export async function answerWaitingCustomer(conv) {
  if ((await lastMessage(conv.id))?.role !== 'user' || await findReplyProblem(conv)) return;

  const history = await loadHistory(conv.id, 17);
  const { content: text } = history.pop();
  const business = await db('businesses').where({ id: conv.business_id }).first();
  const answer = await answerCustomer({ business, conversationId: conv.id, history, text, type: 'resumed_chat' });
  // A customer who has been waiting gets a real answer or stays marked as
  // needing a reply. An automatic notice now would only confuse them.
  if (answer.status !== 'ok' || (await lastMessage(conv.id))?.role !== 'user') return;

  let content = answer.content;
  let confirmed = true;
  if (conv.channel === 'telegram') {
    content = telegram.fit(content);
    confirmed = await telegram.sendMessage(conv.business_id, conv.external_chat_id, content);
  }
  await db('messages').insert({ conversation_id: conv.id, role: 'assistant', content, delivery: confirmed ? null : 'unconfirmed' });
}

/** Why the owner cannot write to this customer, or null when they can. */
export async function findReplyProblem(conv) {
  if (!conv.is_public) return 'This is not a customer conversation.';
  if (conv.channel === 'web_widget') return null;
  if (conv.channel === 'telegram') {
    if (!conv.external_chat_id) return 'This conversation is a test or was saved before replies were possible.';
    const bot = await telegram.getConnection(conv.business_id);
    return bot?.token ? null : 'Connect your Telegram bot under Integrations to reply here.';
  }
  return 'BizAI cannot send messages on this channel yet.';
}
