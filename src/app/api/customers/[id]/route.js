import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const GET = route(member, async (req) => {
  const customer = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!customer) return fail(404, 'Customer not found');

  // Include related data
  const leads = await db('leads').where({ customer_id: customer.id, business_id: req.businessId });
  const appointments = await db('appointments').where({ customer_id: customer.id, business_id: req.businessId });

  return ok({ ...customer, leads, appointments });
});

export const PUT = route(member, async (req) => {
  const customer = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!customer) return fail(404, 'Customer not found');

  const { name, phone, email, notes } = req.body;
  const updates = { updated_at: new Date() };
  if (name !== undefined) updates.name = name;
  if (phone !== undefined) updates.phone = phone;
  if (email !== undefined) updates.email = email;
  if (notes !== undefined) updates.notes = notes;

  await db('customers').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const customer = await db('customers').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!customer) return fail(404, 'Customer not found');

  await db('customers').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'Customer deleted' });
});
