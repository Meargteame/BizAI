import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { MAX_TEXT, readProducts, sameName } from '#server/services/productImport.js';

/** Finds products in a pasted text. Saves nothing. */
export const POST = route(member, async (req) => {
  const { text } = req.body;
  if (typeof text !== 'string' || !text.trim()) return fail(422, 'Paste your posts or price list first');
  if (text.length > MAX_TEXT) return fail(422, 'This text is too long. Paste it in smaller parts.');

  const products = await db('products').where({ business_id: req.businessId }).select('name', 'price', 'currency');
  return ok(readProducts(text).map((found) => {
    const existing = products.find((p) => sameName(p.name, found.name));
    return { ...found, existing: existing ? { price: existing.price, currency: existing.currency } : null };
  }));
}, 'The text could not be read. Please try again.');
