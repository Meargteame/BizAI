import { member, ownerOnly } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { rateLimit } from '#server/rateLimit.js';
import { changeUsername } from '#server/services/usernames.js';

// Every name a shop has had stays reserved for it, so nobody may collect them.
const limit = rateLimit({
  name: 'username', windowMs: 60 * 60 * 1000, max: 10, key: (req) => req.businessId, message: 'Too many changes. Please try again in an hour.',
});

export const PUT = route(member, ownerOnly, limit, async (req) => ok({ slug: await changeUsername(req.businessId, req.body.username) }));
