import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const PUT = route(member, async (req) => {
  const policy = await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!policy) return fail(404, 'Policy not found');

  const { title, content, policy_type } = req.body;
  const updates = { updated_at: new Date() };
  if (title !== undefined) updates.title = title;
  if (content !== undefined) updates.content = content;
  if (policy_type !== undefined) updates.policy_type = policy_type;

  await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).first();
  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const policy = await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!policy) return fail(404, 'Policy not found');

  await db('business_policies').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'Policy deleted' });
});
