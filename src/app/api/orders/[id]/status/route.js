import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { changeOrder, ORDER_ACTIONS } from '#server/services/orders.js';

/** Confirms or cancels an order, and so on. The customer gets a message about it. */
export const POST = route(member, async (req) => {
  if (!ORDER_ACTIONS.includes(req.body.action)) return fail(422, `"action" must be one of: ${ORDER_ACTIONS.join(', ')}`);
  return ok(await changeOrder(req.business, req.params.id, req.body.action));
}, 'This did not work. Please try again.');
