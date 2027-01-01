import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { lookForForgotten } from '#server/services/answerSoon.js';

// Orders to confirm, and customers who wrote last, only got an automatic notice or need a person. Every page asks for
// this now and then, so it is one small query.
export const GET = route(member, async (req) => {
  lookForForgotten();
  const { rows: [counts] } = await db.raw(`
    select cast(count(*) as int) as waiting,
      (select cast(count(*) as int) from orders o where o.business_id = ? and o.status = 'new') as new_orders
    from conversations c
    where c.business_id = ? and c.is_public and (c.handoff_at is not null or (
      select m.role from messages m where m.conversation_id = c.id order by m.created_at desc limit 1
    ) in ('user', 'system'))`, [req.businessId, req.businessId]);
  return ok(counts);
});
