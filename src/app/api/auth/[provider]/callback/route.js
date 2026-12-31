import { isCurrent } from '#server/auth.js';
import db from '#server/db/connection.js';
import { route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import { safeEqual } from '#server/lib/webhookAuth.js';
import { SignInProblem, connectTo, cookie, findOrCreateUser, findProvider, finish, readCookie, seal, unseal } from '#server/services/signIn.js';

function goTo(path, ...cookies) {
  const headers = new Headers({ Location: path });
  for (const c of [cookie('bizai_signin', '', 0), ...cookies]) headers.append('Set-Cookie', c);
  return new Response(null, { status: 303, headers });
}

/** The provider sends the browser back here. */
export const GET = route(async (req) => {
  const { provider } = req.params;
  const { code, state } = req.query;
  const memory = unseal(readCookie(req.headers, 'bizai_signin'));
  const back = (problem) => goTo(memory?.connect ? `/settings?tab=account&problem=${problem}` : `/login?problem=${problem}`);

  // The cookie proves that this browser started it, not a link from someone else.
  if (!findProvider(provider) || memory?.provider !== provider || !state || !safeEqual(state, memory.state)) return back('expired');
  if (!code) return back('cancelled');
  try {
    const person = await finish(provider, code, memory);
    if (memory.connect) {
      // The password may have been reset since, to get someone out of this account
      const user = await db('users').where({ id: memory.connect }).first();
      if (!isCurrent(user, memory.iat)) return back('expired');
      await connectTo(memory.connect, provider, person);
      return goTo('/settings?tab=account');
    }
    const userId = await findOrCreateUser(provider, person);
    return goTo('/signing-in', cookie('bizai_session', seal({ signedInAs: userId }, 60), 60));
  } catch (err) {
    if (err instanceof SignInProblem) return back(err.message);
    reportProblem(`Sign in with ${provider}`, err);
    return back('failed');
  }
});
