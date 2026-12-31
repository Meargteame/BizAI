/** What the owner's AI routes share. */
import config from '../config.js';
import db from '../db/connection.js';
import { fail } from '../http.js';
import { activeConversations } from '../lib/activity.js';
import { localDate, startOfDay } from '../lib/time.js';
import { rateLimit } from '../rateLimit.js';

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

/** Customers type these texts, so they stay short and on one line. */
const short = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 60);

/**
 * The shop's numbers for the AI. Always sent: owners ask in any language, and
 * looking for English words would miss their questions.
 */
export async function buildDataContext(businessId) {
  const today = startOfDay();
  const week = new Date(today.getTime() - 6 * DAY_MS); // with today, 7 days
  const mine = (table) => db(table).where({ business_id: businessId });
  const upcoming = () => mine('appointments').where('date', '>=', localDate()).whereIn('status', ['pending', 'confirmed']);
  const conversations = async (since) => (await activeConversations(businessId, since).countDistinct('c.id as count').first()).count;

  const leads = await mine('leads').first(
    db.raw('count(*) as total'),
    db.raw('count(*) filter (where created_at >= ?) as today', [today]),
    db.raw('count(*) filter (where created_at >= ?) as week', [week]),
    db.raw("count(*) filter (where status = 'new') as waiting"),
  );
  const { count: customers } = await mine('customers').count('id as count').first();
  const { count: appointments } = await upcoming().count('id as count').first();
  const next = await upcoming().orderBy([{ column: 'date' }, { column: 'start_time' }]).limit(MAX_LISTED);

  return [
    `Leads today: ${leads.today}`,
    `Leads in the last 7 days: ${leads.week}`,
    `Total leads: ${leads.total}`,
    `Leads needing follow-up (status: new): ${leads.waiting}`,
    `Conversations today: ${await conversations(today)}`,
    `Conversations in the last 7 days: ${await conversations(week)}`,
    `Total customers: ${customers}`,
    `Upcoming appointments: ${appointments}${appointments > next.length ? ` (the next ${next.length} are listed)` : ''}`,
    ...next.map((a) => `  - ${a.date} ${a.start_time?.slice(0, 5) || 'no time'}: ${short(a.customer_name) || 'no name'}, ${short(a.service) || 'no service'} (${a.status})`),
  ].join('\n');
}
