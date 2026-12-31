import db from '#server/db/connection.js';
import { createToken, isCurrent } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { cookie, readCookie, unseal } from '#server/services/signIn.js';

/** Swaps the cookie from the callback for a normal session, so that no session is ever in an address. */
export const POST = route(async (req) => {
  const { signedInAs, iat } = unseal(readCookie(req.headers, 'bizai_session')) || {};
  const user = signedInAs && await db('users').where({ id: signedInAs }).first();
  if (!isCurrent(user, iat)) return fail(400, 'Please sign in again');
  const response = ok({ token: createToken(user.id) });
  response.headers.append('Set-Cookie', cookie('bizai_session', '', 0));
  return response;
});
