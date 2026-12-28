import { member, ownerOnly } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import * as webhookAuth from '#server/lib/webhookAuth.js';

// The value the owner passes to Telegram's setWebhook as `secret_token`.
export const GET = route(member, ownerOnly, (req) => {
  if (!webhookAuth.telegramWebhooksEnabled()) {
    return fail(503, 'Telegram webhooks are not configured on this server');
  }
  return ok({ secret_token: webhookAuth.telegramSecretFor(req.businessId) });
});
