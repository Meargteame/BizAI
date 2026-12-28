import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { clearDraft } from '#server/services/drafts.js';
import { sendDraft } from '#server/services/inbox.js';
import * as check from '#server/validate.js';

const findConversation = (req) => db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();

// Send the AI's draft, or `content` when the owner changed it. `message_id` is
// the customer's message it answers, so nobody approves a draft they have not seen.
export const POST = route(member, check.fields({ message_id: check.uuid('message ID') }), async (req) => {
  const conv = await findConversation(req);
  if (!conv) return fail(404, 'Conversation not found');
  const { message_id, content } = req.body;
  if (content !== undefined && typeof content !== 'string') return fail(422, 'Write a message first');
  return ok(await sendDraft(conv, message_id, content), 201);
});

// Skip it. The customer stays marked as waiting.
export const DELETE = route(member, async (req) => {
  const conv = await findConversation(req);
  if (!conv) return fail(404, 'Conversation not found');
  await clearDraft(conv.id);
  return ok({});
});
