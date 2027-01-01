import { signedIn } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { rateLimit } from '#server/rateLimit.js';
import { inviteName, join } from '#server/services/team.js';

const limit = rateLimit({ name: 'team-join', windowMs: 15 * 60 * 1000, max: 30, message: 'Too many attempts. Please try again in 15 minutes.' });

/** Which shop an invitation is for. */
export const GET = route(limit, async (req) => ok({ shop: await inviteName(req.query.code) }));

export const POST = route(signedIn, limit, async (req) => ok({ shop: await join(req.userId, req.body.code) }, 201));
