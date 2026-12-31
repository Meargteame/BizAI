import { empty, route } from '#server/http.js';
import { reportProblem } from '#server/lib/alerts.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';
import { lookForForgotten } from '#server/services/answerSoon.js';
import { handleMessage, handleUpdate } from '#server/services/platformBot.js';
import { PLATFORM_BOT_ID } from '#server/services/telegram.js';

/** Updates for the platform's own bot, which every shop shares. */
export const POST = route(async (req) => {
  if (!PLATFORM_BOT_ID || !webhookAuth.telegramWebhooksEnabled()) return empty(503);
  if (!webhookAuth.verifyTelegram(req, 'platform', PLATFORM_BOT_ID)) return empty(401);
  const update = req.body;
  if (!Number.isSafeInteger(update?.update_id)) return empty(400);
  lookForForgotten();
  try {
    if (update.message) {
      const answer = await handleMessage(update.message, update.update_id);
      if (answer === 'busy') return empty(503);
      return answer ? Response.json({ method: 'sendMessage', chat_id: update.message.chat.id, ...answer }) : empty(200);
    }
    return empty(await handleUpdate(update) === 'busy' ? 503 : 200);
  } catch (err) {
    reportProblem('Telegram webhook of the platform bot', err);
    return empty(500); // Telegram will retry
  }
});
