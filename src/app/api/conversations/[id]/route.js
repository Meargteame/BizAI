import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';
import { isAIEnabled } from '#server/services/ai.js';
import { isDraftMode } from '#server/services/drafts.js';
import { eraseChat } from '#server/services/eraseChat.js';
import { findReplyProblem } from '#server/services/inbox.js';
import { extrasFor } from '#server/services/telegramShop.js';

export const GET = route(member, async (req) => {
  const conv = await db('conversations')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!conv) return fail(404, 'Conversation not found');

  const messages = await db('messages')
    .where({ conversation_id: conv.id })
    .orderBy('created_at', 'asc');
  conv.messages = messages;

  if (conv.customer_id) {
    conv.customer = await db('customers').where({ id: conv.customer_id, business_id: req.businessId }).first();
  }
  if (conv.lead_id) {
    conv.lead = await db('leads').where({ id: conv.lead_id, business_id: req.businessId }).first();
  }

  conv.reply_problem = await findReplyProblem(conv);
  conv.ai_enabled = isAIEnabled(req.business);
  conv.drafts_only = isDraftMode(req.business, conv.channel);
  if (conv.ai_draft_for !== messages.at(-1)?.id) conv.ai_draft = null; // something was written since
  const { image_url = null, photos = [] } = conv.ai_draft ? await extrasFor(conv, conv.ai_draft) : {};
  Object.assign(conv, { ai_draft_image: image_url, ai_draft_pictures: photos.length });

  return ok(conv);
});

export const PUT = route(member, async (req) => {
  const conv = await db('conversations')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!conv) return fail(404, 'Conversation not found');

  const { status, title, lead_id, customer_id, handled } = req.body;
  const refError = await findForeignReference(req.businessId, { customer_id, lead_id });
  if (refError) return fail(404, refError);

  const updates = { updated_at: new Date() };
  if (status !== undefined) updates.status = status;
  if (title !== undefined) updates.title = title;
  if (lead_id !== undefined) updates.lead_id = lead_id;
  if (customer_id !== undefined) updates.customer_id = customer_id;
  if (handled === true) Object.assign(updates, { handoff_at: null, handoff_reason: null });

  await db('conversations').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();
  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const isCustomers = await db('conversations').where({ id: req.params.id, business_id: req.businessId, is_public: true }).first('id');
  if (isCustomers && req.memberRole !== 'owner') return fail(403, 'Only the business owner can delete a customer');
  if (!await eraseChat(req.businessId, req.params.id)) return fail(404, 'Conversation not found');
  return ok({ deleted: true });
});
