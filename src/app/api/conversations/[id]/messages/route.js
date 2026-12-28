import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const POST = route(member, async (req) => {
  const conv = await db('conversations')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!conv) return fail(404, 'Conversation not found');

  const { role, content } = req.body;
  if (!role || !content) {
    return fail(422, 'Role and content are required');
  }
  if (!['user', 'assistant'].includes(role)) {
    return fail(422, 'Role must be "user" or "assistant"');
  }

  const [message] = await db('messages')
    .insert({ conversation_id: conv.id, role, content })
    .returning('*');

  // Update conversation timestamp
  await db('conversations').where({ id: conv.id, business_id: req.businessId }).update({ updated_at: new Date() });

  return ok(message, 201);
});
