/** Once a day, the owner hears in Telegram what still waits for their OK. */
import config from '../config.js';
import db from '../db/connection.js';
import { reportProblem } from '../lib/alerts.js';
import { localDate } from '../lib/time.js';
import { cutText, tellOwner } from './ownerAlerts.js';

const HOUR = 60 * 60 * 1000;
const AT_ONCE = 5;
const MAX_A_DAY = 1000;

/** Not what has just come in, and not what has been left for a week. */
function waitingAt(now) {
  const between = [new Date(now - 7 * 24 * HOUR), new Date(now - HOUR)];
  return {
    orders: () => db('orders').where('orders.status', 'new').whereBetween('orders.created_at', between),
    bookings: () => db('appointments').where('appointments.status', 'pending').where('appointments.date', '>=', localDate(now)).whereBetween('appointments.created_at', between),
  };
}

async function remind(business, { orders, bookings }) {
  const numbers = await orders().where({ business_id: business.id }).orderBy('number').pluck('number');
  const { count } = await bookings().where({ business_id: business.id }).first(db.raw('cast(count(*) as int) as count'));
  const ordered = numbers.length > 5 ? `${numbers.length} orders` : numbers.length && `${numbers.length === 1 ? 'order' : 'orders'} ${numbers.map((n) => `#${n}`).join(', ')}`;
  const what = [ordered, count && `${count} ${count === 1 ? 'booking' : 'bookings'}`].filter(Boolean).join(' and ');
  if (!what) return false; // handled just now
  return tellOwner(business, `⏳ Still waiting for your OK at ${cutText(business.name, 100)}: ${what}.`, [[
    ...(numbers.length ? [{ text: 'Open orders', url: `${config.publicUrl}/orders?show=new` }] : []),
    ...(count ? [{ text: 'Open bookings', url: `${config.publicUrl}/appointments` }] : []),
  ]]);
}

/** Sends every reminder that is due. Running it again on the same day sends nothing twice. */
export async function sendReminders(now = new Date()) {
  const today = localDate(now);
  const waiting = waitingAt(now);
  const claim = () => db('businesses').whereIn('id', db('businesses').select('id').whereNotNull('owner_chat_id').whereNull('paused_at')
    .where((q) => q.whereNull('reminded_on').orWhere('reminded_on', '<', today))
    .where((q) => q.whereExists(waiting.orders().whereRaw('orders.business_id = businesses.id'))
      .orWhereExists(waiting.bookings().whereRaw('appointments.business_id = businesses.id')))
    .limit(AT_ONCE).forUpdate().skipLocked())
    .update({ reminded_on: today }).returning('*'); // claimed first: one that fails is left out, never sent twice
  let sent = 0;
  for (let round = 0; round < MAX_A_DAY / AT_ONCE; round++) {
    const shops = await claim();
    if (!shops.length) break;
    await Promise.all(shops.map(async (business) => {
      try {
        if (await remind(business, waiting)) sent++;
      } catch (err) {
        reportProblem('Reminder', err);
      }
    }));
  }
  return sent;
}
