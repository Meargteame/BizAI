import db from '#server/db/connection.js';
import { member, ownerOnly } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { alertLink } from '#server/services/ownerAlerts.js';
import { platformLink } from '#server/services/platformBot.js';
import * as telegram from '#server/services/telegram.js';

// A link that turns on alerts for the Telegram account that opens it
export const POST = route(member, ownerOnly, async (req) => {
  const shared = await telegram.getPlatformBot();
  if (shared) return ok({ url: platformLink('alerts', req.businessId, shared.username) }, 201);
  const bot = await telegram.getConnection(req.businessId);
  if (!bot?.token) return fail(409, 'Connect your Telegram bot first.');
  return ok({ url: alertLink(req.businessId, bot) }, 201);
});

export const DELETE = route(member, ownerOnly, async (req) => {
  await db('businesses').where({ id: req.businessId }).update({ owner_chat_id: null, owner_bot_id: null });
  return ok({});
});
