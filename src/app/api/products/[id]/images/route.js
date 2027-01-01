import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { rateLimit } from '#server/rateLimit.js';
import { addPicture, setPictures } from '#server/services/productImages.js';

const limit = rateLimit({ name: 'product-image', windowMs: 60 * 60 * 1000, max: 600, key: (req) => req.businessId, message: 'Too many pictures at once. Please go on in an hour.' });

/** Adds a picture behind the others. The body is the JPEG itself. */
export const POST = route(member, limit, async (req) => {
  const url = isUuid(req.params.id) && await addPicture(req.businessId, req.params.id, req.rawBody);
  return url ? ok({ url }, 201) : fail(404, 'Product not found');
}, 'The picture could not be saved. Please try again.');

/** { pictures: [address, …] }: these stay, in this order. All others are removed. */
export const PUT = route(member, async (req) => {
  const { pictures } = req.body;
  if (!Array.isArray(pictures) || pictures.some((address) => typeof address !== 'string')) return fail(422, 'Check the pictures.');
  const left = isUuid(req.params.id) && await setPictures(req.businessId, req.params.id, pictures);
  return left ? ok({ pictures: left }) : fail(404, 'Product not found');
}, 'The pictures could not be saved. Please try again.');
