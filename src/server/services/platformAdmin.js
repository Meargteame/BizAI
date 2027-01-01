/** For the people who run Sellumi.ai: all shops, their payments and their feedback. */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { localDate, startOfDay } from '../lib/time.js';
import { isMailConfigured, sendMail } from './mail.js';
import { SOLD } from './orders.js';
import { tellOwner } from './ownerAlerts.js';
import { activeUntil, describePlan } from './shopStatus.js';

const DAY = 24 * 60 * 60 * 1000;
const MAX_MONTHS = 24;
export const PAUSED_NOTICE = 'Your shop on Sellumi.ai is paused. The AI answers nobody, and customers cannot open your pages.';

/** Signed in with a Google account from ADMIN_EMAILS. Google has checked that address; an email typed at registration nobody has. */
export async function isAdmin(userId) {
  if (!config.adminEmails.length) return false;
  return !!await db('user_identities').where({ user_id: userId, provider: 'google' }).whereRaw('lower(label) = any(?)', [config.adminEmails]).first('provider');
}

/** An email to every admin, and a message in Telegram to those who have a shop with alerts. Never throws. */
export async function tellAdmins(subject, text) {
  if (!config.adminEmails.length) return;
  const shops = await db('businesses as b').join('business_members as m', 'm.business_id', 'b.id').join('user_identities as i', 'i.user_id', 'm.user_id')
    .where({ 'i.provider': 'google', 'm.role': 'owner' }).whereRaw('lower(i.label) = any(?)', [config.adminEmails]).whereNotNull('b.owner_chat_id').distinct('b.*');
  const button = [[{ text: 'Open', url: `${config.publicUrl}/admin` }]];
  await Promise.all([
    ...shops.map((shop) => tellOwner(shop, `🛠 ${subject}\n\n${text}`, button)),
    ...(isMailConfigured() ? config.adminEmails.map((to) => sendMail({ to, subject: `Sellumi: ${subject}`, text: `${text}\n\n${config.appUrl}/admin` })) : []),
  ].map((task) => task.catch((err) => console.error('Admin message error:', err.message))));
}

/** Every shop with how it is doing in the last 7 days. */
export async function listShops() {
  const since = new Date(startOfDay() - 6 * DAY);
  const { rows } = await db.raw(`
    select b.id, b.name, b.slug, b.created_at, b.onboarding_completed, b.paused_at, b.pause_reason, b.paid_until, b.trial_ends_at, b.ai_daily_limit_usd, b.ai_enabled,
      owner.name as owner_name, owner.email as owner_email, b.phone,
      (select cast(count(*) as int) from products p where p.business_id = b.id) as products,
      (select display_name from channel_connections c where c.business_id = b.id and c.channel = 'telegram' limit 1) as bot,
      (select cast(count(*) as int) from telegram_accounts a where a.business_id = b.id and a.approved_at is not null and a.is_enabled) as accounts,
      chats.chats, chats.last_message_at, orders.orders, orders.sales,
      (select cast(coalesce(sum(u.cost_usd), 0) as float) from ai_daily_usage u where u.business_id = b.id and u.day >= :since_day) as ai_cost
    from businesses b
    left join lateral (select u.name, u.email from business_members m join users u on u.id = m.user_id where m.business_id = b.id and m.role = 'owner' order by m.created_at limit 1) owner on true
    left join lateral (select cast(count(distinct c.id) filter (where m.created_at >= :since) as int) as chats, max(m.created_at) as last_message_at
      from conversations c join messages m on m.conversation_id = c.id where c.business_id = b.id and c.is_public and m.role = 'user') chats on true
    left join lateral (select cast(count(*) as int) as orders, cast(coalesce(sum(o.total) filter (where o.currency = 'ETB'), 0) as float) as sales
      from orders o where o.business_id = b.id and o.status = any(:sold) and o.confirmed_at >= :since) orders on true
    order by b.created_at desc`, { since, since_day: localDate(since), sold: SOLD });
  return rows.map((shop) => ({ ...shop, plan: describePlan(shop) }));
}

const findShop = async (id, trx = db) => {
  const shop = await trx('businesses').where({ id }).first();
  if (!shop) throw new UserError(404, 'Shop not found');
  return shop;
};

/** `change` can have paused (with reason), ai_daily_limit_usd and add_months. */
export async function changeShop(id, { paused, reason, ai_daily_limit_usd: limit, add_months: months }) {
  const shop = await findShop(id);
  const updates = {};
  if (paused !== undefined) Object.assign(updates, paused === true
    ? { paused_at: shop.paused_at || new Date(), pause_reason: typeof reason === 'string' ? reason.trim().slice(0, 500) || null : null } : { paused_at: null, pause_reason: null });
  if (limit !== undefined) {
    const value = limit === null || limit === '' ? null : Number(limit);
    if (value !== null && !(value >= 0 && value <= 1000)) throw new UserError(422, 'The limit has to be between 0 and 1000 USD.');
    updates.ai_daily_limit_usd = value;
  }
  if (Object.keys(updates).length) await db('businesses').where({ id }).update(updates);
  if (months !== undefined) await extend(db, shop, months);
  if (paused === true && !shop.paused_at) await tellOwner(shop, `⏸ ${PAUSED_NOTICE}${updates.pause_reason ? `\n\nReason: ${updates.pause_reason}` : ''}${config.contactEmail ? `\n\nWrite to ${config.contactEmail} if you have a question.` : ''}`, []);
  if (paused === false && shop.paused_at) await tellOwner(shop, '▶️ Your shop on Sellumi.ai works again.', []);
}

function checkMonths(value) {
  const months = Number(value);
  if (!Number.isInteger(months) || months < 1 || months > MAX_MONTHS) throw new UserError(422, `Choose between 1 and ${MAX_MONTHS} months.`);
  return months;
}

/** Counts on from what is left. */
async function extend(trx, shop, value) {
  const months = checkMonths(value);
  const until = activeUntil(shop) || shop.paid_until;
  const from = until && until > new Date() ? until : new Date();
  const [{ paid_until }] = await trx('businesses').where({ id: shop.id }).update({ paid_until: trx.raw('?::timestamptz + make_interval(months => ?)', [from, months]) }).returning('paid_until');
  return paid_until;
}

/** The seller says that they have paid. */
export async function reportPayment(business, price, { months: value, reference }) {
  const months = checkMonths(value);
  const text = typeof reference === 'string' ? reference.trim().slice(0, 200) : '';
  if (!text) throw new UserError(422, 'Write the number of your payment, or the name it came from.');
  try {
    const [payment] = await db('payments').insert({ business_id: business.id, months, amount: months * price, reference: text }).returning('*');
    return payment;
  } catch (err) {
    if (err.code === '23505') throw new UserError(409, 'We are still checking your last payment.');
    throw err;
  }
}

const day = (date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'long' }).format(date);

/** Someone has looked whether the money is there. */
export async function decidePayment(id, isConfirmed) {
  const { shop, until } = await db.transaction(async (trx) => {
    const [payment] = await trx('payments').where({ id, status: 'waiting' }).update({ status: isConfirmed ? 'confirmed' : 'refused', decided_at: new Date() }).returning('*');
    if (!payment) throw new UserError(409, 'This payment has been decided already.');
    const row = await trx('businesses').where({ id: payment.business_id }).forUpdate().first();
    return { shop: row, until: isConfirmed ? await extend(trx, row, payment.months) : null };
  });
  await tellOwner(shop, isConfirmed ? `✅ We have your payment. Thank you! Sellumi.ai works for ${shop.name} until ${day(until)}.`
    : `We could not find your payment for ${shop.name}. Please check it and send it again under Settings, Plan.`, [[{ text: 'Open my plan', url: `${config.publicUrl}/settings?tab=plan` }]]);
}
