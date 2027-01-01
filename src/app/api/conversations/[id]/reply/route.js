import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { sendReply } from '#server/services/inbox.js';

// A message from the owner to the customer. `photo` is a small JPEG in base64.
export const POST = route(member, async (req) => {
  const conv = await db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!conv) return fail(404, 'Conversation not found');
  const { content, photo } = req.body;
  return ok(await sendReply(req.business, conv, content, { photo: typeof photo === 'string' ? Buffer.from(photo, 'base64') : null }), 201);
});
