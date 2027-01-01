import db from '#server/db/connection.js';
import config from '#server/config.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { visitorLimit } from '#server/lib/publicApi.js';
import { isPaused } from '#server/services/assistant.js';
import { findBusinessByUsername } from '#server/services/usernames.js';

// The customer's own conversation, so that the chat page can show the owner's
// replies and survive a reload. The random conversation ID is the only key to
// it. An open page asks every few seconds, so this has its own, higher limit.
export const GET = route(visitorLimit('public-chat', config.publicRateLimitPerMinute * 10), async (req) => {
  const { slug, conversationId } = req.params;
  const business = isUuid(conversationId) && await findBusinessByUsername(slug);
  if (isUuid(conversationId) && !business) return fail(403, 'This shop is closed at the moment'); // the chat itself is not gone
  const conversation = business && await db('conversations')
    .where({ id: conversationId, business_id: business.id, is_public: true, channel: 'web_widget' })
    .first('id', 'lead_id');
  if (!conversation) return fail(404, 'Conversation not found');

  const messages = await db('messages')
    .where({ conversation_id: conversation.id })
    .orderBy('created_at', 'desc')
    .limit(100)
    .select('id', 'role', 'content', 'image_url');
  return ok({ messages: messages.reverse(), ai_paused: await isPaused(conversation.id), has_contact: !!conversation.lead_id });
}, 'Failed to load conversation');
