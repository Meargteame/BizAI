import { adminOnly, signedIn, withValidId } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { changeShop } from '#server/services/platformAdmin.js';

/** Pauses a shop or lets it go on, sets its daily AI limit, or adds paid months. */
export const PUT = route(signedIn, adminOnly, withValidId, async (req) => {
  await changeShop(req.params.id, req.body);
  return ok({});
});
