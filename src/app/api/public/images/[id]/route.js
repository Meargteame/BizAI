import db from '#server/db/connection.js';
import { empty, route } from '#server/http.js';
import config from '#server/config.js';
import { visitorLimit } from '#server/lib/publicApi.js';
import { isUuid } from '#server/lib/tenant.js';

// Many phones can share one address, and a shop's page has many pictures.
const limit = visitorLimit('public-image', config.publicRateLimitPerMinute * 20);

/** A product's picture, for customers and for Telegram. It never changes: a new picture gets a new address. */
export const GET = route(limit, async (req) => {
  if (Object.keys(req.query).length) return empty(404); // "?1", "?2" and so on would get past the cache
  const picture = isUuid(req.params.id) && await db('product_images').where({ id: req.params.id }).first('data');
  if (!picture) return empty(404);
  return new Response(picture.data, { headers: {
    'Content-Type': 'image/jpeg',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'public, max-age=86400, s-maxage=86400, immutable',
  } });
});
