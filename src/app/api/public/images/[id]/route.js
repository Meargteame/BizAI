import db from '#server/db/connection.js';
import { empty, route } from '#server/http.js';
import config from '#server/config.js';
import { visitorLimit } from '#server/lib/publicApi.js';
import { isUuid } from '#server/lib/tenant.js';

// Many phones can share one address, and a shop's page has many pictures.
const limit = visitorLimit('public-image', config.publicRateLimitPerMinute * 20);

/** A product's picture, for customers and for Telegram, or a photo that a shop sent in a chat. It never changes: a new picture gets a new address. */
export const GET = route(limit, async (req) => {
  if (Object.keys(req.query).length) return empty(404); // "?1", "?2" and so on would get past the cache
  const { id } = req.params;
  const product = isUuid(id) && await db('product_images').where({ id }).first('data');
  const picture = product || (isUuid(id) && await db('message_images').where({ id }).first('data'));
  if (!picture) return empty(404);
  return new Response(picture.data, { headers: {
    'Content-Type': 'image/jpeg',
    'X-Content-Type-Options': 'nosniff',
    // A photo from a chat stays out of shared caches: a deleted chat has to be gone
    'Cache-Control': product ? 'public, max-age=86400, s-maxage=86400, immutable' : 'private, max-age=3600',
  } });
});
