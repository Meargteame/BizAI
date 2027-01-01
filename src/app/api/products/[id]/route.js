import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { readOptions, saveOptions, withOptions } from '#server/services/productOptions.js';
import { readStock } from '#server/services/stock.js';
import { withPictures } from '#server/services/productImages.js';

export const GET = route(member, async (req) => {
  const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!product) return fail(404, 'Product not found');
  return ok((await withPictures(await withOptions([product])))[0]);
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

  const stock = readStock(req.body.stock, product.name);
  if (stock !== undefined) updates.stock = stock;

  const options = req.body.options === undefined ? null : readOptions(req.body.options);

  const updated = await db.transaction(async (trx) => {
    await trx('businesses').where({ id: req.businessId }).forUpdate().first('id'); // first, like when an order is confirmed
    const mine = () => trx('products').where({ id: req.params.id, business_id: req.businessId });
    await mine().update(updates);
    await mine().where({ stock: 0 }).update({ is_available: false }); // also when the last one was sold while this was being edited
    if (options) await saveOptions(trx, req.businessId, product.id, options);
    return (await withPictures(await withOptions([await mine().first()], trx), trx))[0];
  });
  return ok(updated);
});

export const DELETE = route(member, async (req) => {
  const product = await db('products').where({ id: req.params.id, business_id: req.businessId }).first();
  if (!product) return fail(404, 'Product not found');

  await db.transaction(async (trx) => {
    await trx('businesses').where({ id: req.businessId }).forUpdate().first('id');
    await trx('products').where({ id: req.params.id, business_id: req.businessId }).del();
  });
  return Response.json({ success: true, message: 'Product deleted' });
});
