import config from '#server/config.js';
import { empty, ok, route } from '#server/http.js';
import { safeEqual } from '#server/lib/webhookAuth.js';
import { rateLimit } from '#server/rateLimit.js';
import { answerAllForgotten } from '#server/services/answerSoon.js';
import { sendReminders } from '#server/services/reminders.js';
import { startTrials } from '#server/services/shopStatus.js';
import { sendWeeklyReports } from '#server/services/weeklyReport.js';

const limit = rateLimit({ name: 'daily-jobs', windowMs: 60 * 60 * 1000, max: 10, key: () => 'all', message: 'Later' });

/**
 * What has to happen without anybody opening a page. Vercel calls it once a
 * day, see vercel.json. Running it more often does nothing twice, so it also
 * works without CRON_SECRET; with one, only the right caller gets in.
 */
export const GET = route(async (req) => {
  if (config.cronSecret && !safeEqual(req.headers.get('authorization') || '', `Bearer ${config.cronSecret}`)) return empty(401);
  return null;
}, limit, async () => {
  await startTrials();
  await answerAllForgotten();
  await sendReminders();
  await sendWeeklyReports();
  return ok({});
});
