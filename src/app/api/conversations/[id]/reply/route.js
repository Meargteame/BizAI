import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { pauseEnd } from '#server/services/assistant.js';
import { findReplyProblem, lastMessage, MAX_REPLY_LENGTH } from '#server/services/inbox.js';
import * as telegram from '#server/services/telegram.js';

// A message from the owner to the customer. The AI stays quiet afterwards.
export const POST = route(member, async (req) => {
  const conv = await db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!conv) return fail(404, 'Conversation not found');

  const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
  if (!content) return fail(422, 'Write a message first');
  if (content.length > MAX_REPLY_LENGTH) {
    return fail(422, `Message is too long (max ${MAX_REPLY_LENGTH} characters)`);
  }
  const problem = await findReplyProblem(conv);
  if (problem) return fail(409, problem);

  // Pause first, so the AI cannot speak over the owner while this is sent.
  const row = () => db('conversations').where({ id: conv.id, business_id: req.businessId });
  const ai_paused_until = pauseEnd();
  await row().update({ ai_paused_until });

  let confirmed = true;
  if (conv.channel === 'telegram') {
    try {
      confirmed = await telegram.sendMessage(req.businessId, conv.external_chat_id, content);
    } catch (err) {
      // Undo only our own pause, and not while a customer is waiting: the
      // pause may have held back the AI's answer to them.
      if ((await lastMessage(conv.id))?.role !== 'user') {
        await row().where({ ai_paused_until }).update({ ai_paused_until: conv.ai_paused_until });
      }
      throw err;
    }
  }

  const [message] = await db('messages')
    .insert({ conversation_id: conv.id, role: 'owner', content, delivery: confirmed ? null : 'unconfirmed' })
    .returning('*');
  await row().update({ updated_at: new Date() });
  return ok({
    message,
    ai_paused_until,
    warning: confirmed ? null : 'Telegram did not confirm this message, so it may or may not have arrived. Check Telegram before sending it again.',
  }, 201);
});
