import { member, ownerOnly } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { isUuid } from '#server/lib/tenant.js';
import { approveChannel, removeChannel } from '#server/services/telegramChannels.js';

const handle = (change) => route(member, ownerOnly, async (req) => (
  isUuid(req.params.id) && await change(req.businessId, req.params.id) ? ok({}) : fail(404, 'Channel not found')
));

/** Lets new posts in a channel change the shop's products. */
export const PUT = handle(approveChannel);
export const DELETE = handle(removeChannel);
