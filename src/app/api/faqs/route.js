import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const GET = route(member, async (req) => {
  const faqs = await db('faqs').where({ business_id: req.businessId }).orderBy('sort_order', 'asc');
  return ok(faqs);
});

export const POST = route(member, async (req) => {
  const { question, answer, sort_order } = req.body;
  if (!question || !answer) {
    return fail(422, 'Question and answer are required');
  }
  const [faq] = await db('faqs')
    .insert({ business_id: req.businessId, question, answer, sort_order: sort_order || 0 })
    .returning('*');
  return ok(faq, 201);
});
