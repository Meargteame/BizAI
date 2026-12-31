/**
 * Drafts: in some channels the AI may not answer by itself. It writes a draft,
 * and the owner sends, changes or skips it. A conversation has at most one,
 * and it always answers the customer's latest message.
 */
import db from '../db/connection.js';

export const DRAFT_CHANNELS = ['web_widget', 'telegram', 'telegram_business', 'whatsapp'];

const NO_DRAFT = { ai_draft: null, ai_draft_for: null, ai_draft_warnings: null };

export const isDraftMode = (business, channel) => business.ai_draft_channels.includes(channel);

/**
 * `messageId` is the customer's message that the draft answers. Resolves to
 * false when something was written after it; the draft would be out of date.
 */
export async function saveDraft(conversationId, { messageId, text, warnings = [] }) {
  const saved = await db('conversations')
    .where({ id: conversationId })
    .whereRaw('?::uuid = (select m.id from messages m where m.conversation_id = conversations.id order by m.created_at desc limit 1)', [messageId])
    .update({ ai_draft: text, ai_draft_for: messageId, ai_draft_warnings: warnings });
  return saved > 0;
}

/** Drops the draft, or only the one for `messageId`. Resolves to whether there was one. */
export async function clearDraft(conversationId, messageId = null) {
  const query = db('conversations').where({ id: conversationId }).whereNotNull('ai_draft_for');
  if (messageId) query.where({ ai_draft_for: messageId });
  return (await query.update(NO_DRAFT)) > 0;
}

/** Puts a draft back that could not be sent, unless there is a newer one. */
export async function restoreDraft(conv) {
  await db('conversations').where({ id: conv.id }).whereNull('ai_draft_for')
    .update({ ai_draft: conv.ai_draft, ai_draft_for: conv.ai_draft_for, ai_draft_warnings: conv.ai_draft_warnings });
}
