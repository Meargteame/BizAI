import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const PUT = route(member, async (req) => {
  const faq = await db('faqs').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!faq) return fail(404, 'FAQ not found');

  const { question, answer, sort_order } = req.body;
  const updates = { updated_at: new Date() };
  if (question !== undefined) updates.question = question;
  if (answer !== undefined) updates.answer = answer;
  if (sort_order !== undefined) updates.sort_order = sort_order;

  await db('faqs').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('faqs').where({ id: req.params.id, business_id: req.businessId }).first();
  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const faq = await db('faqs').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!faq) return fail(404, 'FAQ not found');

  await db('faqs').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'FAQ deleted' });
});
