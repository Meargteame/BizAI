import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { findForeignReference } from '#server/lib/tenant.js';
import { isAIEnabled } from '#server/services/ai.js';
import { findReplyProblem } from '#server/services/inbox.js';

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
  conv.ai_enabled = isAIEnabled();

  return ok(conv);
});

export const PUT = route(member, async (req) => {
  const conv = await db('conversations')
    .where({ id: req.params.id, business_id: req.businessId })
    .first();
  if (!conv) return fail(404, 'Conversation not found');

  const { status, title, lead_id, customer_id } = req.body;
  const refError = await findForeignReference(req.businessId, { customer_id, lead_id });
  if (refError) return fail(404, refError);

  const updates = { updated_at: new Date() };
  if (status !== undefined) updates.status = status;
  if (title !== undefined) updates.title = title;
  if (lead_id !== undefined) updates.lead_id = lead_id;
  if (customer_id !== undefined) updates.customer_id = customer_id;

  await db('conversations').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('conversations').where({ id: req.params.id, business_id: req.businessId }).first();
  return ok(updated);
});
