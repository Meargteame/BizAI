/** Appointment date and time rules. Dates are plain YYYY-MM-DD, times are 24-hour HH:MM. */

import { TIME_ZONE } from './time.js';

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
}

/** Is this local date and time already over? */
function isPast(date, time, now = new Date()) {
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short',
  }).format(now); // "YYYY-MM-DD HH:MM"
  return `${date} ${time.slice(0, 5)}` < local;
}

/** Returns an error message for a badly formatted date or time, or null. */
function findFormatError({ date, start_time, end_time }) {
  if (date !== undefined && !isValidDate(date)) return 'Date must be a valid YYYY-MM-DD date';
  for (const time of [start_time, end_time]) {
    if (time && !isValidTime(time)) return 'Time must be in HH:MM format';
  }
  return null;
}

export { isValidDate, isValidTime, isPast, findFormatError };
