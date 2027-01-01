import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { listMembers } from '#server/services/team.js';

export const GET = route(member, async (req) => ok(await listMembers(req.businessId)));
