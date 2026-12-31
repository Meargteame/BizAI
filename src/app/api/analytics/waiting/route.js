import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { lookForForgotten } from '#server/services/answerSoon.js';

// Customers who wrote last, only got an automatic notice or need a person. Every page asks for
// this now and then, so it is one small query.
export const GET = route(member, async (req) => {
  lookForForgotten();
  const { rows: [{ waiting }] } = await db.raw(`
    select cast(count(*) as int) as waiting from conversations c
    where c.business_id = ? and c.is_public and (c.handoff_at is not null or (
      select m.role from messages m where m.conversation_id = c.id order by m.created_at desc limit 1
    ) in ('user', 'system'))`, [req.businessId]);
  return ok({ waiting });
});
