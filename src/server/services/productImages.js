/** Pictures of products. The browser makes them small before they are uploaded. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';

export const PATH = '/api/public/images/';
export const MAX_BYTES = 1024 * 1024;
const MAX_SHOP_BYTES = 100 * 1024 * 1024; // all pictures of one shop

export const isJpeg = (bytes) => bytes.length > 100 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Resolves to the new address, or null when there is no such product. With `onlyIfNone`, a picture that is there stays. */
export async function savePicture(businessId, productId, bytes, { onlyIfNone = false } = {}) {
  if (!bytes || !isJpeg(bytes)) throw new UserError(422, 'This picture cannot be used. Please try another one.');
  if (bytes.length > MAX_BYTES) throw new UserError(413, 'This picture is too large. Please try a smaller one.');
  return db.transaction(async (trx) => {
    await trx('businesses').where({ id: businessId }).forUpdate().first('id'); // first, like in saveProducts()
    const product = await trx('products').where({ id: productId, business_id: businessId }).first('id', 'image_url');
    if (!product || (onlyIfNone && product.image_url)) return null;
    await trx('product_images').where({ product_id: productId }).del();
    const { used } = await trx('product_images').where({ business_id: businessId }).first(trx.raw('coalesce(sum(octet_length(data)), 0) as used'));
    if (Number(used) + bytes.length > MAX_SHOP_BYTES) throw new UserError(422, 'Your shop has no room for more pictures. Remove some first.');
    const [{ id }] = await trx('product_images').insert({ business_id: businessId, product_id: productId, data: bytes }).returning('id');
    await trx('products').where({ id: productId }).update({ image_url: PATH + id, updated_at: new Date() });
    return PATH + id;
  });
}

export async function removePicture(businessId, productId) {
  await db('product_images').where({ business_id: businessId, product_id: productId }).del();
  return db('products').where({ business_id: businessId, id: productId }).update({ image_url: null, updated_at: new Date() });
}

/** The address Telegram can load a picture from, or null. */
export function publicPicture(imageUrl) {
  if (imageUrl?.startsWith(PATH)) return config.publicUrl ? config.publicUrl + imageUrl : null;
  return /^https:\/\//.test(imageUrl || '') ? imageUrl : null;
}
