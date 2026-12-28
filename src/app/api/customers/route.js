import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const GET = route(member, async (req) => {
  const { search } = req.query;
  let query = db('customers').where({ business_id: req.businessId }).orderBy('created_at', 'desc');
  if (search) {
    query = query.where(function () {
      this.where('name', 'ilike', `%${search}%`)
        .orWhere('email', 'ilike', `%${search}%`)
        .orWhere('phone', 'ilike', `%${search}%`);
    });
  }
  const customers = await query;
  return ok(customers);
});

export const POST = route(member, async (req) => {
  const { name, phone, email, notes } = req.body;
  if (!name) return fail(422, 'Customer name is required');

  const [customer] = await db('customers')
    .insert({ business_id: req.businessId, name, phone: phone || null, email: email || null, notes: notes || null })
    .returning('*');
  return ok(customer, 201);
});
