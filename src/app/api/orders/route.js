import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { loadItems } from '#server/services/orders.js';

const MAX_SHOWN = 500;

export const GET = route(member, async (req) => {
  const orders = await db('orders').where({ business_id: req.businessId }).orderBy('number', 'desc').limit(MAX_SHOWN);
  const items = orders.length ? await loadItems(orders.map((o) => o.id)) : [];
  const byOrder = Map.groupBy(items, (i) => i.order_id);
  return ok(orders.map((o) => ({ ...o, items: byOrder.get(o.id) || [] })));
});
