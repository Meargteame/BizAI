/** The week of a shop, sent to its owner in Telegram on Mondays. */
import config from '../config.js';
import db from '../db/connection.js';
import { activeConversations } from '../lib/activity.js';
import { reportProblem } from '../lib/alerts.js';
import { localDate, startOfDay } from '../lib/time.js';
import { money, SOLD } from './orders.js';
import { cutText, tellOwner } from './ownerAlerts.js';

const DAY = 24 * 60 * 60 * 1000;
const AT_ONCE = 5;
const MAX_A_DAY = 1000;

/** The Monday of the week that `now` is in, as YYYY-MM-DD. */
export function mondayOf(now = new Date()) {
  const today = localDate(now);
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  return new Date(new Date(today) - sinceMonday * DAY).toISOString().slice(0, 10);
}

async function numbersOf(business, from, to) {
  const currency = business.currency || 'ETB';
  const [{ count: chats }, { count: leads }, sales] = await Promise.all([
    activeConversations(business.id, from).where('m.created_at', '<', to).countDistinct('c.id as count').first(),
    db('leads').where({ business_id: business.id }).where('created_at', '>=', from).where('created_at', '<', to).count('id as count').first(),
    db('orders').where({ business_id: business.id, currency }).whereIn('status', SOLD).where('confirmed_at', '>=', from).where('confirmed_at', '<', to)
      .first(db.raw('cast(count(*) as int) as count'), db.raw('cast(coalesce(sum(total), 0) as float) as total')),
  ]);
  return { chats: Number(chats), leads: Number(leads), orders: sales.count, total: sales.total };
}

const compared = (now, before, show = String) => (before || now ? `${show(now)} (${show(before)} the week before)` : show(now));

/** The text about the seven days before `monday`, or null when there was nothing to tell. */
export async function reportFor(business, monday) {
  const end = startOfDay(monday);
  const start = new Date(end - 7 * DAY);
  const [week, before] = [await numbersOf(business, start, end), await numbersOf(business, new Date(start - 7 * DAY), start)];
  if (!Object.values(week).some(Boolean)) return null;
  const best = await db('order_items as i').join('orders as o', 'o.id', 'i.order_id')
    .where({ 'o.business_id': business.id }).whereIn('o.status', SOLD).where('o.confirmed_at', '>=', start).where('o.confirmed_at', '<', end)
    .groupBy('i.name').orderByRaw('sum(i.quantity) desc, i.name').first('i.name', db.raw('cast(sum(i.quantity) as int) as sold'));
  const { count: open } = await db('orders').where({ business_id: business.id, status: 'new' }).first(db.raw('cast(count(*) as int) as count'));
  const birr = (value) => money(value, business.currency || 'ETB');
  return [
    `📊 Last week at ${cutText(business.name, 100)}:`, '',
    `💬 Chats: ${compared(week.chats, before.chats)}`,
    `👤 New leads: ${compared(week.leads, before.leads)}`,
    `🛒 Confirmed orders: ${compared(week.orders, before.orders)}`,
    `💰 Sales: ${compared(week.total, before.total, birr)}`,
    best && `⭐ Sold most: ${cutText(best.name, 100)} (${best.sold})`,
    open > 0 && `\n${open === 1 ? 'One order still waits' : `${open} orders still wait`} for your OK.`,
  ].filter((line) => typeof line === 'string').join('\n');
}

/** Sends every report that is due. Running it again sends nothing twice. */
export async function sendWeeklyReports(now = new Date()) {
  const monday = mondayOf(now);
  let sent = 0;
  const claim = () => db('businesses').whereIn('id', db('businesses').select('id').whereNotNull('owner_chat_id').where({ weekly_report: true }).whereNull('paused_at')
    .where('created_at', '<', startOfDay(monday)).where((q) => q.whereNull('reported_on').orWhere('reported_on', '<', monday)).limit(AT_ONCE).forUpdate().skipLocked())
    .update({ reported_on: monday }).returning('*'); // claimed first: one that fails is left out, never sent twice
  for (let round = 0; round < MAX_A_DAY / AT_ONCE; round++) {
    const shops = await claim();
    if (!shops.length) break;
    await Promise.all(shops.map(async (business) => {
      try {
        const text = await reportFor(business, monday);
        if (text && await tellOwner(business, text, [[{ text: 'Open Sellumi.ai', url: `${config.publicUrl}/dashboard` }, { text: 'Stop these reports', callback_data: `report:${business.id}` }]])) sent++;
      } catch (err) {
        reportProblem('Weekly report', err);
      }
    }));
  }
  return sent;
}
