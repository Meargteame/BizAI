import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { MAX_PRODUCTS, sameName } from '#server/services/productImport.js';

const MAX_PRICE = 9_999_999_999;

function problemWith(p) {
  if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !p.name.trim()) return 'Every product needs a name';
  if (p.name.trim().length > 255) return 'A product name is too long';
  if (p.price !== null && !(typeof p.price === 'number' && p.price >= 0 && p.price <= MAX_PRICE)) return `Check the price of ${p.name.trim()}`;
  if (p.description != null && (typeof p.description !== 'string' || p.description.length > 2000)) return `The description of ${p.name.trim()} is too long`;
  if (!['ETB', 'USD', 'EUR'].includes(p.currency)) return `Check the currency of ${p.name.trim()}`;
  return null;
}

/** Saves all or none. A product with the same name gets the new price instead of a copy. */
export const POST = route(member, async (req) => {
  const { products } = req.body;
  if (!Array.isArray(products) || !products.length) return fail(422, 'Choose at least one product');
  if (products.length > MAX_PRODUCTS) return fail(422, `Save at most ${MAX_PRODUCTS} products at once`);
  const problem = products.map(problemWith).find(Boolean);
  if (problem) return fail(422, problem);

  const result = await db.transaction(async (trx) => {
    // One import at a time for each shop, so that pressing twice adds nothing twice
    await trx('businesses').where({ id: req.businessId }).forUpdate().first('id');
    const known = await trx('products').where({ business_id: req.businessId }).select('id', 'name');
    let added = 0;
    let updated = 0;
    for (const p of products) {
      const is_available = p.is_available !== false;
      const existing = known.find((k) => sameName(k.name, p.name));
      if (existing) {
        await trx('products').where({ id: existing.id, business_id: req.businessId })
          .update({ is_available, updated_at: new Date(), ...(p.price !== null && { price: p.price, currency: p.currency }) });
        updated++;
      } else {
        const [row] = await trx('products').insert({
          business_id: req.businessId, name: p.name.trim(), description: p.description?.trim() || null, price: p.price, currency: p.currency, is_available,
        }).returning(['id', 'name']);
        known.push(row);
        added++;
      }
    }
    return { added, updated };
  });
  return ok(result, 201);
}, 'The products could not be saved. Please try again.');
