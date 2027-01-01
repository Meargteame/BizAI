import { member, ownerOnly } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { rateLimit } from '#server/rateLimit.js';
import { invite } from '#server/services/team.js';

const limit = rateLimit({ name: 'team-invites', windowMs: 60 * 60 * 1000, max: 20, key: (req) => req.businessId, message: 'Too many invitations. Please try again in an hour.' });

export const POST = route(member, ownerOnly, limit, async (req) => ok(await invite(req.businessId), 201));
