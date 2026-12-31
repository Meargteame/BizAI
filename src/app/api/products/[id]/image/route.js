import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { rateLimit } from '#server/rateLimit.js';
import { removePicture, savePicture } from '#server/services/productImages.js';

const limit = rateLimit({ name: 'product-image', windowMs: 60 * 60 * 1000, max: 300, key: (req) => req.businessId, message: 'Too many pictures at once. Please go on in an hour.' });

/** The body is the JPEG itself. */
export const POST = route(member, limit, async (req) => {
  const image_url = isUuid(req.params.id) && await savePicture(req.businessId, req.params.id, req.rawBody);
  return image_url ? ok({ image_url }, 201) : fail(404, 'Product not found');
}, 'The picture could not be saved. Please try again.');

export const DELETE = route(member, async (req) => (
  isUuid(req.params.id) && await removePicture(req.businessId, req.params.id) ? ok({ image_url: null }) : fail(404, 'Product not found')
));
