import { signedIn } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { rateLimit } from '#server/rateLimit.js';
import { begin, cookie, findProvider, seal } from '#server/services/signIn.js';

const MINUTES = 10;
const limit = rateLimit({ name: 'sign-in-start', windowMs: 60000, max: 30, message: 'Too many attempts. Please wait a minute.' });

/** Answers with the provider's address. With `connect`, it is added to the account that is signed in. */
export const POST = route(limit, async (req) => {
  const { provider } = req.params;
  if (!findProvider(provider)) return fail(404, 'This way to sign in is not available');
  if (req.body.connect) {
    const refused = await signedIn(req);
    if (refused) return refused;
  }
  const { url, memory } = begin(provider);
  const response = ok({ url });
  response.headers.append('Set-Cookie', cookie('bizai_signin', seal({ ...memory, connect: req.userId || null }, MINUTES * 60), MINUTES * 60));
  return response;
});
