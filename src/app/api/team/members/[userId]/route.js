import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { removeMember } from '#server/services/team.js';

export const DELETE = route(member, async (req) => {
  const { userId } = req.params;
  if (req.memberRole !== 'owner' && userId !== req.userId) return fail(403, 'Only the business owner can do this');
  if (!isUuid(userId)) return fail(404, 'Not found');
  await removeMember(req.businessId, userId);
  return ok({});
});
