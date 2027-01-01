import { adminOnly, signedIn, withValidId } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { decidePayment } from '#server/services/platformAdmin.js';

export const PUT = route(signedIn, adminOnly, withValidId, async (req) => {
  if (typeof req.body.confirmed !== 'boolean') return fail(422, '"confirmed" must be true or false');
  await decidePayment(req.params.id, req.body.confirmed);
  return ok({});
});
