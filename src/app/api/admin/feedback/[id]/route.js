import db from '#server/db/connection.js';
import { adminOnly, signedIn, withValidId } from '#server/auth.js';
import { ok, route } from '#server/http.js';

/** Read and dealt with. */
export const PUT = route(signedIn, adminOnly, withValidId, async (req) => {
  await db('feedback').where({ id: req.params.id }).update({ done_at: new Date() });
  return ok({});
});
