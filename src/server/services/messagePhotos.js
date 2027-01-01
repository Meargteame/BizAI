/** Photos that a shop sends to a customer. The browser makes them small before they are uploaded. */
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { isJpeg, MAX_BYTES, PATH } from './productImages.js';

const MAX_SHOP_BYTES = 100 * 1024 * 1024;

/** Throws a UserError when the photo cannot be sent or kept. */
export async function checkPhoto(businessId, bytes) {
  if (!isJpeg(bytes)) throw new UserError(422, 'This photo cannot be used. Please try another one.');
  if (bytes.length > MAX_BYTES) throw new UserError(413, 'This photo is too large. Please try a smaller one.');
  const { used } = await db('message_images').where({ business_id: businessId }).first(db.raw('coalesce(sum(octet_length(data)), 0) as used'));
  if (Number(used) + bytes.length > MAX_SHOP_BYTES) throw new UserError(422, 'There is no room for more photos. Delete some old chats first.');
}

/** Keeps the photo of a stored message, and gives the message its address. */
export async function keepPhoto(trx, businessId, messageId, bytes) {
  const [{ id }] = await trx('message_images').insert({ business_id: businessId, message_id: messageId, data: bytes }).returning('id');
  const [message] = await trx('messages').where({ id: messageId }).update({ image_url: PATH + id }).returning('*');
  return message;
}
