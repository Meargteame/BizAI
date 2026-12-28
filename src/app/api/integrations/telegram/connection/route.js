import { member, ownerOnly } from '#server/auth.js';
import { ok, route } from '#server/http.js';
import * as telegram from '#server/services/telegram.js';

export const POST = route(member, ownerOnly, async (req) => {
  const { username } = await telegram.connect(req.businessId, req.body.token);
  return ok({ bot_username: username }, 201);
});

export const DELETE = route(member, ownerOnly, async (req) => {
  await telegram.disconnect(req.businessId);
  return Response.json({ success: true });
});
