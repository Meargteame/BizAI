// Businesses have no timezone setting yet; BizAI currently serves Ethiopia only.
const TIME_ZONE = 'Africa/Addis_Ababa';

/** Today's date in that zone, as YYYY-MM-DD. */
function localDate(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, dateStyle: 'short' }).format(now);
}

module.exports = { TIME_ZONE, localDate };
