import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';

export const GET = route(member, async (req) => {
  const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!product) return fail(404, 'Product not found');
  return ok(product);
});

export const PUT = route(member, async (req) => {
  const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!product) return fail(404, 'Product not found');

  const { name, description, category, price, currency, is_available, image_url, notes } = req.body;
  const updates = { updated_at: new Date() };
  if (name !== undefined) updates.name = name.trim();
  if (description !== undefined) updates.description = description;
  if (category !== undefined) updates.category = category;
  if (price !== undefined) updates.price = price;
  if (currency !== undefined) updates.currency = currency;
  if (is_available !== undefined) updates.is_available = is_available;
  if (image_url !== undefined) updates.image_url = image_url;
  if (notes !== undefined) updates.notes = notes;

  await db('products').where({ id: req.params.id, business_id: req.businessId }).update(updates);
  const updated = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();

  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!product) return fail(404, 'Product not found');

  await db('products').where({ id: req.params.id, business_id: req.businessId }).del();
  return Response.json({ success: true, message: 'Product deleted' });
});
