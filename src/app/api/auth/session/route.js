import { createToken } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { cookie, readCookie, unseal } from '#server/services/signIn.js';

/** Swaps the cookie from the callback for a normal session, so that no session is ever in an address. */
export const POST = route((req) => {
  const { signedInAs } = unseal(readCookie(req.headers, 'bizai_session')) || {};
  if (!signedInAs) return fail(400, 'Please sign in again');
  const response = ok({ token: createToken(signedInAs) });
  response.headers.append('Set-Cookie', cookie('bizai_session', '', 0));
  return response;
});
