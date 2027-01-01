// Businesses have no timezone setting yet; this matches src/server/lib/time.js.
const timeZone = 'Africa/Addis_Ababa';

const format = (options) => {
  const f = new Intl.DateTimeFormat('en-GB', options);
  return (date) => f.format(date);
};
const time = format({ timeZone, hour: '2-digit', minute: '2-digit' });
const dayMonth = format({ timeZone, day: 'numeric', month: 'short' });
const dayMonthYear = format({ timeZone, day: 'numeric', month: 'short', year: 'numeric' });
// Plain dates have no time zone. They are read and written as UTC, so the day never moves.
const plainWeekday = format({ timeZone: 'UTC', weekday: 'short' });
const plainDay = format({ timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const plainShort = format({ timeZone: 'UTC', day: 'numeric', month: 'short' });

const isoDate = new Intl.DateTimeFormat('sv-SE', { timeZone });

/** The local date as YYYY-MM-DD, optionally some days from now. */
export const localDate = (offset = 0) => isoDate.format(Date.now() + offset * 24 * 60 * 60 * 1000);

const relativeDay = (date) => ({ [localDate(-1)]: 'Yesterday', [localDate()]: 'Today', [localDate(1)]: 'Tomorrow' })[date];

/** When something happened, as short as it can be: "14:05", "Yesterday", "18 Dec". */
export function shortTime(timestamp) {
  if (!timestamp) return '—';
  const at = new Date(timestamp);
  const date = isoDate.format(at);
  if (date === localDate()) return time(at);
  if (date === localDate(-1)) return 'Yesterday';
  return date.slice(0, 4) === localDate().slice(0, 4) ? dayMonth(at) : dayMonthYear(at);
}

/** The same with the time of day: "14:05", "Yesterday, 14:05", "18 Dec, 14:05". */
export function fullTime(timestamp) {
  const short = shortTime(timestamp);
  const clock = time(new Date(timestamp));
  return short === clock ? clock : `${short}, ${clock}`;
}

/** A plain YYYY-MM-DD date: ["Today", "Sun, 27 Dec 2026"]. The first part is empty for other days. */
export const dayLabel = (date) => [relativeDay(date) || '', plainDay(new Date(date))];

export const chartDay = (date, withWeekday) => {
  const d = new Date(date);
  return withWeekday ? `${plainWeekday(d)} ${d.getUTCDate()}` : plainShort(d);
};

export const initials = (name) => name?.trim().split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 2) || '?';

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const CHANNELS = {
  telegram: { label: 'Telegram', visitor: 'Telegram customer', color: '#4AA8E8' },
  telegram_business: { label: 'My Telegram', visitor: 'Telegram customer', color: '#7FB6F5' },
  whatsapp: { label: 'WhatsApp', visitor: 'WhatsApp customer', color: '#5CC86B' },
  web_widget: { label: 'Shop page', visitor: 'Shop page visitor', color: '#2CCFDA' },
  ai_assistant: { label: 'AI Co-Pilot', visitor: 'You', color: '#A9ACAF' },
  manual: { label: 'Added by you', color: '#A9ACAF' },
};
CHANNELS.web = CHANNELS.web_widget;
CHANNELS.ai_chat = CHANNELS.web_widget;
CHANNELS.web_form = CHANNELS.web_widget; // the contact form on the chat page

export const channelLabel = (channel) => CHANNELS[channel]?.label || channel || '—';

/* ── Conversations ── */
export const isOwnChat = (conv) => !conv.is_public;
export const customerName = (conv) => conv.customer_name || CHANNELS[isOwnChat(conv) ? 'ai_assistant' : conv.channel]?.visitor || 'Customer';
/** The customer wrote last, only got an automatic notice or needs a person. */
export const needsReply = (conv) => conv.is_public && (!!conv.handoff_at || ['user', 'system'].includes(conv.last_message?.role));
