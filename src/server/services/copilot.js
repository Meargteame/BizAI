/** What the owner's AI routes share. */
import config from '../config.js';
import db from '../db/connection.js';
import { fail } from '../http.js';
import { activeConversations, dailyActivity } from '../lib/activity.js';
import { localDate, startOfDay } from '../lib/time.js';
import { rateLimit } from '../rateLimit.js';
import { money, SOLD, withDetails } from './orders.js';

/** Step: comes before signing in, so that wrong tokens count too. */
export const aiLimit = rateLimit({
  name: 'ai',
  windowMs: 60 * 1000,
  max: config.aiRateLimitPerMinute,
  message: 'Too many AI requests. Please wait a moment.',
});

/** Tells the owner plainly that no AI text was produced, and why. */
export function aiFailure({ status }) {
  if (status === 'disabled') {
    return fail(503, 'The AI assistant is turned off because no API key is configured on the server.', { code: 'ai_disabled' });
  }
  if (status === 'limited') {
    return fail(429, 'Your business has reached its AI limit for today. It resets at midnight.', { code: 'ai_limit' });
  }
  return fail(502, 'The AI service did not respond. Nothing was generated. Please try again in a moment.', { code: 'ai_error' });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LISTED = 10; // every question pays for this text
const FEW = 5;

/** Customers type these texts, so they stay short and on one line. */
const short = (value) => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
const day = (value) => (typeof value === 'string' ? value : localDate(value));
const list = (title, lines) => (lines.length ? [title, ...lines.map((line) => `  - ${line}`)] : []);

/** The shop's confirmed orders since `since`, in words. */
async function salesSince(businessId, currency, since) {
  const { count, total } = await db('orders').where({ business_id: businessId, currency }).whereIn('status', SOLD).where('confirmed_at', '>=', since)
    .first(db.raw('cast(count(*) as int) as count'), db.raw('cast(coalesce(sum(total), 0) as float) as total'));
  return `${money(total, currency)} from ${count} confirmed orders`;
}

/**
 * What the owner's assistant reads from the database. Always sent: owners ask
 * in any language, and looking for English words would miss their questions.
 */
export async function buildDataContext(business) {
  const businessId = business.id;
  const currency = business.currency || 'ETB';
  const today = startOfDay();
  const week = new Date(today.getTime() - 6 * DAY_MS); // with today, 7 days
  const month = new Date(today.getTime() - 29 * DAY_MS);
  const mine = (table) => db(table).where({ business_id: businessId });
  const upcoming = () => mine('appointments').where('date', '>=', localDate()).whereIn('status', ['pending', 'confirmed']);
  const conversations = async (since) => (await activeConversations(businessId, since).countDistinct('c.id as count').first()).count;

  const leads = await mine('leads').first(
    db.raw('count(*) as total'),
    db.raw('count(*) filter (where created_at >= ?) as today', [today]),
    db.raw('count(*) filter (where created_at >= ?) as week', [week]),
    db.raw("count(*) filter (where status = 'new') as waiting"),
  );
  const newest = await mine('leads').orderBy('created_at', 'desc').limit(MAX_LISTED);
  const { count: customers } = await mine('customers').count('id as count').first();
  const { count: appointments } = await upcoming().count('id as count').first();
  const next = await upcoming().orderBy([{ column: 'date' }, { column: 'start_time' }]).limit(MAX_LISTED);

  const { count: toConfirm } = await mine('orders').where({ status: 'new' }).count('id as count').first();
  const orders = await withDetails(await mine('orders').orderBy('number', 'desc').limit(MAX_LISTED));
  const best = await db('order_items as i').join('orders as o', 'o.id', 'i.order_id')
    .where({ 'o.business_id': businessId }).whereIn('o.status', SOLD).where('o.confirmed_at', '>=', month)
    .groupBy('i.name').orderByRaw('sum(i.quantity) desc, i.name').limit(5).select('i.name', db.raw('cast(sum(i.quantity) as int) as sold'));
  const { rows: waiting } = await db.raw(`
    select u.name, c.channel from conversations c left join customers u on u.id = c.customer_id
    where c.business_id = ? and c.is_public and (c.handoff_at is not null or (
      select m.role from messages m where m.conversation_id = c.id order by m.created_at desc limit 1
    ) in ('user', 'system'))
    order by c.updated_at desc`, [businessId]);
  const few = await mine('products').where('stock', '<=', FEW).orderBy('stock').limit(MAX_LISTED).select('name', 'stock');
  const fewOptions = await db('product_options as o').join('products as p', 'p.id', 'o.product_id')
    .where({ 'o.business_id': businessId }).where('o.stock', '<=', FEW).orderBy('o.stock').limit(MAX_LISTED).select('p.name', 'o.name as option', 'o.stock');
  const days = await dailyActivity(businessId, 7);

  return [
    `Leads today: ${leads.today}`,
    `Leads in the last 7 days: ${leads.week}`,
    `Total leads: ${leads.total}`,
    `Leads needing follow-up (status: new): ${leads.waiting}`,
    ...list(`The latest leads, newest first${Number(leads.total) > newest.length ? ` (${newest.length} of ${leads.total})` : ''}:`, newest.map((l) => `${day(l.created_at)}: ${short(l.name) || 'no name'}${l.phone ? `, phone ${short(l.phone)}` : ''}${l.interest ? `, interested in ${short(l.interest)}` : ''} (${l.status})`)),
    `Conversations today: ${await conversations(today)}`,
    `Conversations in the last 7 days: ${await conversations(week)}`,
    ...list('Day by day:', days.map((d) => `${day(d.date)}: ${d.conversations} conversations, ${d.leads} new leads`)),
    `Customers waiting for a reply: ${waiting.length}`,
    ...list('They are:', waiting.slice(0, MAX_LISTED).map((c) => `${short(c.name) || 'no name'} (${c.channel})`)),
    `Total customers: ${customers}`,
    `Sales today: ${await salesSince(businessId, currency, today)}`,
    `Sales in the last 7 days: ${await salesSince(businessId, currency, week)}`,
    `Sales in the last 30 days: ${await salesSince(businessId, currency, month)}`,
    ...list('Sold most in the last 30 days:', best.map((b) => `${b.name}: ${b.sold}`)),
    `Orders waiting to be confirmed: ${toConfirm}`,
    ...list('The latest orders, newest first:', orders.map((o) => `#${o.number}, ${day(o.created_at)}, ${short(o.customer_name || o.phone) || 'no name'}: ${o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}, ${o.total === null ? 'total not known' : money(o.total, o.currency)}, ${o.status}${o.paid_at ? ', paid' : ''}`)),
    ...list('Few left in stock:', [...few.map((p) => `${p.name}: ${p.stock}`), ...fewOptions.map((p) => `${p.name} (${p.option}): ${p.stock}`)]),
    `Upcoming appointments: ${appointments}${appointments > next.length ? ` (the next ${next.length} are listed)` : ''}`,
    ...next.map((a) => `  - ${day(a.date)} ${a.start_time?.slice(0, 5) || 'no time'}: ${short(a.customer_name) || 'no name'}, ${short(a.service) || 'no service'} (${a.status})`),
  ].join('\n');
}

/** What the assistant may do for the owner that it must not do for customers. */
export const OWNER_RULES = `

You are talking to the owner about their own shop. The names and phone numbers of their customers in the data are theirs to see: give them when asked. Never say that you cannot see something that is in the data. When the owner is unhappy about a number, answer with one or two things they can do, based on the data.`;
