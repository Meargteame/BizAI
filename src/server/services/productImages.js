/** Pictures of products. The browser makes them small before they are uploaded. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { MAX_PICTURES } from '../../lib/pictures.js';

export const PATH = '/api/public/images/';
export const MAX_BYTES = 1024 * 1024;
const MAX_SHOP_BYTES = 100 * 1024 * 1024; // all pictures of one shop

export const isJpeg = (bytes) => bytes.length > 100 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

const ORDER = [{ column: 'sort_order' }, { column: 'created_at' }];
const addressOf = ({ id }) => PATH + id;

/** Most pages show one picture, products.image_url. That is always the first. Resolves to all addresses. */
async function showFirst(trx, productId) {
  const pictures = (await trx('product_images').where({ product_id: productId }).orderBy(ORDER).select('id')).map(addressOf);
  await trx('products').where({ id: productId }).update({ image_url: pictures[0] || null, updated_at: new Date() });
  return pictures;
}

/** The product, once nobody else is changing its shop's products. */
async function lockProduct(trx, businessId, productId) {
  await trx('businesses').where({ id: businessId }).forUpdate().first('id'); // first, like in saveProducts()
  return trx('products').where({ id: productId, business_id: businessId }).first('id');
}

/**
 * Adds a picture behind the others. Resolves to its address, or null when
 * there is no such product. `place` is for the photos of one channel post: it
 * puts them in order, whichever comes first, and one too many is left out.
 */
export async function addPicture(businessId, productId, bytes, { place = null } = {}) {
  if (!bytes || !isJpeg(bytes)) throw new UserError(422, 'This picture cannot be used. Please try another one.');
  if (bytes.length > MAX_BYTES) throw new UserError(413, 'This picture is too large. Please try a smaller one.');
  return db.transaction(async (trx) => {
    if (!await lockProduct(trx, businessId, productId)) return null;
    const { count, last } = await trx('product_images').where({ product_id: productId })
      .first(trx.raw('cast(count(*) as int) as count'), trx.raw('max(sort_order) as last'));
    if (count >= MAX_PICTURES) {
      if (place !== null) return null;
      throw new UserError(422, `A product can have ${MAX_PICTURES} pictures. Remove one first.`);
    }
    const { used } = await trx('product_images').where({ business_id: businessId }).first(trx.raw('coalesce(sum(octet_length(data)), 0) as used'));
    if (Number(used) + bytes.length > MAX_SHOP_BYTES) throw new UserError(422, 'Your shop has no room for more pictures. Remove some first.');
    const [picture] = await trx('product_images').insert({ business_id: businessId, product_id: productId, data: bytes, sort_order: place ?? (count ? last + 1 : 0) }).returning('id');
    await showFirst(trx, productId);
    return addressOf(picture);
  });
}

/** Keeps the pictures with these addresses, in this order, and removes the others. Resolves to those that are left, or null when there is no such product. */
export const setPictures = (businessId, productId, wanted) => db.transaction(async (trx) => {
  if (!await lockProduct(trx, businessId, productId)) return null;
  const mine = () => trx('product_images').where({ product_id: productId });
  const known = await mine().pluck('id');
  const kept = [...new Set(wanted)].map((address) => known.find((id) => address === PATH + id)).filter(Boolean);
  await mine().whereNotIn('id', kept).del();
  for (const [sort_order, id] of kept.entries()) await mine().where({ id }).update({ sort_order });
  return showFirst(trx, productId);
});

/** The products with `pictures`: the addresses of all their pictures, the first one first. */
export async function withPictures(products, trx = db) {
  const rows = products.length ? await trx('product_images').whereIn('product_id', products.map((p) => p.id)).orderBy(ORDER).select('id', 'product_id') : [];
  return products.map((product) => {
    const own = rows.filter((row) => row.product_id === product.id).map(addressOf);
    return { ...product, pictures: own.length ? own : [product.image_url].filter(Boolean) }; // an address from elsewhere has no row
  });
}

/** The address Telegram can load a picture from, or null. */
export function publicPicture(imageUrl) {
  if (imageUrl?.startsWith(PATH)) return config.publicUrl ? config.publicUrl + imageUrl : null;
  return /^https:\/\//.test(imageUrl || '') ? imageUrl : null;
}
