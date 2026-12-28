import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const GET = route(member, async (req) => {
  const policies = await db('business_policies').where({ business_id: req.businessId }).orderBy('created_at', 'desc');
  return ok(policies);
});

export const POST = route(member, async (req) => {
  const { title, content, policy_type } = req.body;
  if (!title || !content) {
    return fail(422, 'Title and content are required');
  }
  const [policy] = await db('business_policies')
    .insert({ business_id: req.businessId, title, content, policy_type: policy_type || null })
    .returning('*');
  return ok(policy, 201);
});
