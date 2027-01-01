/**
 * Appointments that customers ask for on the chat page. Each belongs to a chat,
 * so that the customer hears there what the shop decides.
 */
import config from '../config.js';
import db from '../db/connection.js';
import { UserError } from '../http.js';
import { ethiopianTime, ethiopianTimeInEnglish } from '../../lib/ethiopianTime.js';
import { isPast } from '../lib/booking.js';
import { isUuid } from '../lib/tenant.js';
import { BUTTON_REPLY } from './ai.js';
import { normalizePhone, storePhone } from './contacts.js';
import { clearDraft } from './drafts.js';
import { languageOf, tellChat } from './orders.js';
import { cutText } from './ownerAlerts.js';

const clock = (time) => time.slice(0, 5);

const TEXTS = {
  en: {
    asked: (when, shop) => `We have your request for ${when}. ${shop} will confirm it here. It is not final until then.`,
    confirmed: (when) => `✅ Your appointment is confirmed: ${when}.`,
    moved: (when) => `📅 Your appointment has a new time: ${when}. If it does not suit you, write it here.`,
    cancelled: (when) => `Your appointment on ${when} was cancelled. If you want another time, write it here.`,
    when: (date, time) => `${date} at ${clock(time)} (${ethiopianTimeInEnglish(time)})`,
  },
  am: {
    asked: (when, shop) => `የቀጠሮ ጥያቄዎ ደርሶናል፦ ${when}። ${shop} እዚህ ያረጋግጥልዎታል። እስከዚያ ድረስ የመጨረሻ አይደለም።`,
    confirmed: (when) => `✅ ቀጠሮዎ ተረጋግጧል፦ ${when}።`,
    moved: (when) => `📅 የቀጠሮዎ ሰዓት ተቀይሯል፦ ${when}። ካልተመቸዎት እዚህ ይጻፉ።`,
    cancelled: (when) => `የ${when} ቀጠሮዎ ተሰርዟል። ሌላ ሰዓት ከፈለጉ እዚህ ይጻፉ።`,
    when: (date, time) => `${date}፣ ${ethiopianTime(time)} (${clock(time)})`,
  },
};

async function textFor(business, conversationId, kind, { date, start_time: time }) {
  const t = TEXTS[await languageOf(business, conversationId)];
  return t[kind](time ? t.when(date, time) : date, business.name);
}

/**
 * Stores what a customer asks for. `conversationId` is the chat on the page, if
 * they have one. Resolves to { appointment, conversationId, reply, messageId }.
 */
export async function requestBooking(business, conversationId, { name, phone, email, service, date, start_time, end_time, notes }) {
  const title = `Appointment: ${service}`.slice(0, 80);
  const own = isUuid(conversationId)
    && await db('conversations').where({ id: conversationId, business_id: business.id, is_public: true, channel: 'web_widget' }).first('id');
  const id = own?.id || (await db('conversations').insert({ business_id: business.id, channel: 'web_widget', title, status: 'open', is_public: true }).returning('id'))[0].id;
  await storePhone(business.id, id, { phone: normalizePhone(phone) || phone, name, interest: own ? '' : title });

  const { customer_id } = await db('conversations').where({ id }).first('customer_id');
  if (email) await db('customers').where({ id: customer_id }).whereNull('email').update({ email });
  const [appointment] = await db('appointments').insert({
    business_id: business.id, conversation_id: id, customer_id, customer_name: name, customer_phone: phone, service, date, start_time, end_time, status: 'pending', notes,
  }).returning('*');
  await db('analytics_events').insert({ business_id: business.id, event_type: 'appointment_booked', event_data: JSON.stringify({ channel: 'web_widget', appointment_id: appointment.id }) });

  const reply = await textFor(business, id, 'asked', appointment);
  const messageId = await db.transaction(async (trx) => {
    const add = async (role, content, external_id = null) => (await trx('messages')
      .insert({ conversation_id: id, role, content, external_id, created_at: trx.raw('clock_timestamp()') }).returning('id'))[0].id;
    await add('user', [`I want an appointment: ${service}, ${date} at ${clock(start_time)}`, `Phone: ${phone}`, notes].filter(Boolean).join('\n').slice(0, 4000));
    await trx('conversations').where({ id }).update({ updated_at: new Date() });
    return add('system', reply, BUTTON_REPLY);
  });
  await clearDraft(id); // it answers what came before
  return { appointment, conversationId: id, reply, messageId };
}

/** What a change means for the customer, or null when they need not hear of it. */
function newsIn(before, after) {
  if (after.date && isPast(after.date, after.start_time || '23:59')) return null;
  if (after.status === 'cancelled') return ['pending', 'confirmed'].includes(before.status) ? 'cancelled' : null;
  if (after.status !== 'confirmed') return null;
  if (before.status !== 'confirmed') return 'confirmed';
  return before.date !== after.date || clock(before.start_time || '') !== clock(after.start_time || '') ? 'moved' : null;
}

/** Tells the customer in their chat. Resolves to a warning for the owner, or null. */
export async function tellAboutBooking(business, before, after) {
  const news = newsIn(before, after);
  if (!news || !after.conversation_id) return null; // typed in by the shop itself: it has the phone number
  return tellChat(business, after.conversation_id, await textFor(business, after.conversation_id, news, news === 'cancelled' ? before : after));
}

/* ── In the owner's Telegram ── */

const STATUS_OF = { confirm: 'confirmed', cancel: 'cancelled' };
const HEADLINES = { pending: '📅 Appointment request', confirmed: '✅ Confirmed appointment', completed: '✅ Completed appointment', cancelled: '✖️ Cancelled appointment' };

export const bookingText = (a) => [
  `${HEADLINES[a.status] || '📅 Appointment'} from ${cutText(a.customer_name || 'a customer', 60)}`, `${a.service || 'Appointment'}, ${a.date}${a.start_time ? ` at ${clock(a.start_time)}` : ''}`,
  a.customer_phone && `Phone: ${a.customer_phone}`, a.notes && `Notes: ${cutText(a.notes, 1000)}`,
  a.conversation_id && '\nReply to this message to write to the customer.',
].filter(Boolean).join('\n');

export const bookingButtons = (a) => [
  [
    ...(a.status === 'pending' ? [{ text: '✅ Confirm', callback_data: `b:confirm:${a.id}` }] : []),
    ...(['pending', 'confirmed'].includes(a.status) ? [{ text: '✖️ Cancel', callback_data: `b:cancel:${a.id}` }] : []),
  ],
  [{ text: 'Open appointments', url: `${config.publicUrl}/appointments` }],
].filter((row) => row.length);

/** "Confirm" or "Cancel". Resolves to { appointment, warning }; throws a UserError when it has been decided. */
export async function decideBooking(business, id, action) {
  const mine = () => db('appointments').where({ id, business_id: business.id });
  const before = await mine().first();
  if (!before) throw new UserError(404, 'This appointment was deleted.');
  const [appointment] = await mine().whereIn('status', action === 'confirm' ? ['pending'] : ['pending', 'confirmed'])
    .update({ status: STATUS_OF[action], updated_at: new Date() }).returning('*');
  if (!appointment) throw new UserError(409, `This appointment is ${before.status} already.`);
  return { appointment, warning: await tellAboutBooking(business, before, appointment) };
}
