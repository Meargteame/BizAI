import db from '#server/db/connection.js';
import config from '#server/config.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { visitorLimit } from '#server/lib/publicApi.js';
import { isPaused } from '#server/services/assistant.js';

// The customer's own conversation, so that the chat page can show the owner's
// replies and survive a reload. The random conversation ID is the only key to
// it. An open page asks every few seconds, so this has its own, higher limit.
export const GET = route(visitorLimit('public-chat', config.publicRateLimitPerMinute * 10), async (req) => {
  const { slug, conversationId } = req.params;
  const conversation = isUuid(conversationId) && await db('conversations as c')
    .join('businesses as b', 'b.id', 'c.business_id')
    .where({ 'c.id': conversationId, 'b.slug': slug, 'c.is_public': true, 'c.channel': 'web_widget' })
    .first('c.id', 'c.lead_id');
  if (!conversation) return fail(404, 'Conversation not found');

  const messages = await db('messages')
    .where({ conversation_id: conversation.id })
    .orderBy('created_at', 'desc')
    .limit(100)
    .select('id', 'role', 'content');
  return ok({ messages: messages.reverse(), ai_paused: await isPaused(conversation.id), has_contact: !!conversation.lead_id });
}, 'Failed to load conversation');
