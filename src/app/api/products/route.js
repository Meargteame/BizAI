import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { readOptions, saveOptions, withOptions } from '#server/services/productOptions.js';
import { readStock } from '#server/services/stock.js';
import { withPictures } from '#server/services/productImages.js';

export const GET = route(member, async (req) => {
  const { category, available, search } = req.query;
  let query = db('products').where({ business_id: req.businessId }).orderBy('created_at', 'desc');

  if (category) query = query.where({ category });
  if (available === 'true') query = query.where({ is_available: true });
  if (available === 'false') query = query.where({ is_available: false });
  if (search) query = query.where('name', 'ilike', `%${search}%`);

  return ok(await withPictures(await withOptions(await query)));
});

export const POST = route(member, async (req) => {
  const { name, description, category, price, currency, is_available, image_url, notes } = req.body;
  if (!name) return fail(422, 'Product name is required');

  const options = readOptions(req.body.options || []);
  const stock = readStock(req.body.stock, name) ?? null;

  const product = await db.transaction(async (trx) => {
    const [created] = await trx('products').insert({
      business_id: req.businessId,
      name: name.trim(),
      description: description || null,
      category: category || null,
      price: price != null ? price : null,
      currency: currency || req.business.currency || 'ETB',
      is_available: is_available !== false && stock !== 0,
      stock,
      image_url: image_url || null,
      notes: notes || null,
    }).returning('*');
    await saveOptions(trx, req.businessId, created.id, options);
    return (await withPictures(await withOptions([created], trx), trx))[0];
  });

  return ok(product, 201);
}, 'Something went wrong while saving the product');
