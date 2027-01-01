import { member } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import { dailyActivity } from '#server/lib/activity.js';

// Customer chats and new leads per day, for the dashboard chart
export const GET = route(member, async (req) => ok(await dailyActivity(req.businessId, req.query.days === '30' ? 30 : 7)));
