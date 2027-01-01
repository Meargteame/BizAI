/** Sizes, colours and other versions of a product, each of which can be sold out or have its own price. */
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { sameName } from './productImport.js';

const MAX_OPTIONS = 40;
const MAX_NAME = 100;
const MAX_PRICE = 9_999_999_999;

/** Checks what the owner entered. Throws a UserError that says what is wrong. */
export function readOptions(options) {
  if (!Array.isArray(options)) throw new UserError(422, 'Check the sizes and colours.');
  if (options.length > MAX_OPTIONS) throw new UserError(422, `At most ${MAX_OPTIONS} sizes or colours fit in one product.`);
  const read = options.map((o) => {
    const name = typeof o?.name === 'string' ? o.name.trim() : '';
    if (!name || name.length > MAX_NAME) throw new UserError(422, `Every size or colour needs a name of at most ${MAX_NAME} characters.`);
    const hasPrice = o.price !== null && o.price !== undefined && o.price !== '';
    const price = hasPrice ? Number(o.price) : null;
    if (hasPrice && !(price >= 0 && price <= MAX_PRICE)) throw new UserError(422, `Check the price of ${name}.`);
    return { id: o.id, name, price, is_available: o.is_available !== false };
  });
  const twice = read.find((o, i) => read.some((other, j) => j > i && sameName(o.name, other.name)));
  if (twice) throw new UserError(422, `"${twice.name}" is there twice.`);
  return read;
}

/** Takes the place of what the product had. An option with a known `id` stays the same one, so that orders and baskets still find it. */
export async function saveOptions(trx, businessId, productId, options) {
  const mine = () => trx('product_options').where({ business_id: businessId, product_id: productId });
  const known = await mine().pluck('id');
  const kept = options.filter((o) => known.includes(o.id)).map((o) => o.id);
  await mine().whereNotIn('id', kept).del();
  for (const [sort_order, { id, ...values }] of options.entries()) {
    if (kept.includes(id)) await mine().where({ id }).update({ ...values, sort_order });
    else await trx('product_options').insert({ ...values, sort_order, business_id: businessId, product_id: productId });
  }
}

/** The products with their `options`. */
export async function withOptions(products, trx = db) {
  const options = products.length ? await trx('product_options').whereIn('product_id', products.map((p) => p.id)).orderBy('sort_order')
    .select('id', 'product_id', 'name', 'price', 'is_available') : [];
  return products.map((p) => ({ ...p, options: options.filter((o) => o.product_id === p.id) }));
}
