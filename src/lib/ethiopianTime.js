/** Clock and opening hours in Ethiopia. Used by the chat page and the server, so it imports nothing. */

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const AMHARIC = { night: 'ሌሊት', morning: 'ጠዋት', afternoon: 'ከሰዓት', evening: 'ማታ' };
const ENGLISH = { night: 'at night', morning: 'in the morning', afternoon: 'in the afternoon', evening: 'in the evening' };

/** "09:00" as { part: 'morning', clock: '3:00' }, or null when it is not a time. */
function toEthiopianClock(time) {
  const [hour, minute] = time.split(':').map(Number);
  if (!(hour >= 0 && hour <= 24)) return null;
  const part = hour % 24 < 6 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  return { part, clock: `${(hour + 6) % 12 || 12}:${String(minute || 0).padStart(2, '0')}` };
}

/**
 * "08:00" on the Ethiopian clock, which starts six hours later. People say
 * "2 in the morning" for 08:00, and a model that converts by itself gets it wrong.
 */
export function ethiopianTime(time) {
  const t = toEthiopianClock(time);
  return t ? `${AMHARIC[t.part]} ${t.clock}` : time;
}

/** The same in English for the interface: "3:00 in the morning, Ethiopian time". */
export function ethiopianTimeInEnglish(time) {
  const t = toEthiopianClock(time);
  return t ? `${t.clock} ${ENGLISH[t.part]}, Ethiopian time` : time;
}

/** Weekday and time in Ethiopia, wherever the customer is. */
export function shopClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Addis_Ababa', weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type) => parts.find(p => p.type === type).value;
  return { day: get('weekday'), time: `${get('hour')}:${get('minute')}` };
}

/** The weekday of a YYYY-MM-DD date; undefined when it is not a date. */
export const weekdayOf = (date) => DAYS[(new Date(date).getUTCDay() + 6) % 7];

/** null when the shop has not entered its hours for that day. */
export function hoursOn(openingHours, day) {
  const h = openingHours?.[day.toLowerCase()] || openingHours?.[day];
  return h && (h.closed || (h.open && h.close)) ? h : null;
}

const closesAfterMidnight = (h) => h.close <= h.open;

/** Whether the shop is open at that weekday and time; null when it has not entered its hours. */
export function openStatus(openingHours, { day, time }) {
  // After midnight a bar can still be open from the evening before.
  const before = hoursOn(openingHours, DAYS[(DAYS.indexOf(day) + 6) % 7]);
  if (before && !before.closed && closesAfterMidnight(before) && time < before.close) {
    return { open: true, text: `Open until ${before.close}` };
  }
  const h = hoursOn(openingHours, day);
  if (!h) return null;
  if (h.closed) return { open: false, text: 'Closed today' };
  if (time < h.open) return { open: false, text: `Opens at ${h.open}` };
  if (closesAfterMidnight(h) || time < h.close) return { open: true, text: `Open until ${h.close}` };
  return { open: false, text: 'Closed now' };
}
