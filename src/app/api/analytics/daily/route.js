import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { TIME_ZONE, localDate, startOfDay } from '#server/lib/time.js';

// Customer chats and new leads per day, for the dashboard chart. Quiet days are 0.
export const GET = route(member, async (req) => {
  const days = req.query.days === '30' ? 30 : 7;
  const today = localDate();
  const since = new Date(startOfDay(today).getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  const { rows } = await db.raw(`
    with chats as (
      select cast(m.created_at at time zone :tz as date) as day, cast(count(distinct c.id) as int) as total
      from conversations c join messages m on m.conversation_id = c.id
      where c.business_id = :bid and c.is_public and m.role = 'user' and m.created_at >= :since
      group by 1
    ), new_leads as (
      select cast(created_at at time zone :tz as date) as day, cast(count(*) as int) as total
      from leads where business_id = :bid and created_at >= :since
      group by 1
    )
    select d.day as date, coalesce(chats.total, 0) as conversations, coalesce(new_leads.total, 0) as leads
    from (select cast(:today as date) - i as day from generate_series(0, cast(:days as int) - 1) i) d
    left join chats on chats.day = d.day
    left join new_leads on new_leads.day = d.day
    order by d.day`, { tz: TIME_ZONE, bid: req.businessId, since, today, days });
  return ok(rows);
});
