import { member, ownerOnly } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { platformLink } from '#server/services/platformBot.js';
import { getPlatformBot } from '#server/services/telegram.js';

// A link that connects the Telegram account that opens it to this shop, or with
// { "for": "newbot" } lets that person make a bot for the shop
export const POST = route(member, ownerOnly, async (req) => {
  const bot = await getPlatformBot();
  if (!bot) return fail(503, 'Telegram cannot be reached right now. Please try again in a moment.');
  const kind = req.body.for === 'newbot' ? 'newbot' : 'connect';
  if (kind === 'newbot' && !bot.canMakeBots) return fail(503, 'Bots cannot be made here yet. Paste the token of your own bot instead.');
  return ok({ url: platformLink(kind, req.businessId, bot.username) }, 201);
});
