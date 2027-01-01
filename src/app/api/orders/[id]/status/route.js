import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { changeOrder, ORDER_ACTIONS } from '#server/services/orders.js';

/** Confirms or cancels an order, and so on. The customer gets a message about it. */
export const POST = route(member, async (req) => {
  if (!ORDER_ACTIONS.includes(req.body.action)) return fail(422, `"action" must be one of: ${ORDER_ACTIONS.join(', ')}`);
  const seen = req.body.seen ? new Date(req.body.seen) : null; // updated_at of the order on the owner's screen
  if (seen && Number.isNaN(seen.getTime())) return fail(422, '"seen" must be a time');
  return ok(await changeOrder(req.business, req.params.id, req.body.action, { seen, reference: req.body.reference, anyway: req.body.anyway === true }));
}, 'This did not work. Please try again.');
