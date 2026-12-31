import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { editOrder, findOrder } from '#server/services/orders.js';

export const GET = route(member, async (req) => {
  const order = await findOrder(req.businessId, req.params.id);
  return order ? ok(order) : fail(404, 'Order not found');
});

export const PUT = route(member, async (req) => ok(await editOrder(req.business, req.params.id, req.body)), 'The order could not be saved. Please try again.');
