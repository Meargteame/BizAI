import { signedIn } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { disconnect, providerNames } from '#server/services/signIn.js';

export const DELETE = route(signedIn, async (req) => {
  if (!providerNames.includes(req.params.provider)) return fail(404, 'Not found');
  if (!(await disconnect(req.userId, req.params.provider))) return fail(409, 'This is your only way to sign in, so it cannot be removed.');
  return ok({});
});
