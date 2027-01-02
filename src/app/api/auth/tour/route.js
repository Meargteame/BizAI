import db from '#server/db/connection.js';
import { signedIn } from '#server/auth.js';
import { ok, route } from '#server/http.js';

/** The first-time tour was finished or skipped. */
export const POST = route(signedIn, async (req) => {
  await db('users').where({ id: req.userId }).update({ tour_seen_at: new Date() });
  return ok({ tour_seen: true });
});
