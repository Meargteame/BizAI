import db from '#server/db/connection.js';
import { member } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { later } from '#server/lib/later.js';
import { rateLimit } from '#server/rateLimit.js';
import { tellAdmins } from '#server/services/platformAdmin.js';

const MAX = 2000;
const limit = rateLimit({ name: 'feedback', windowMs: 60 * 60 * 1000, max: 10, key: (req) => req.businessId, message: 'Thank you! You have sent a lot already. Please try again in an hour.' });

/** A question, a problem or a wish of a seller. */
export const POST = route(member, limit, async (req) => {
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (!text) return fail(422, 'Write a message first');
  if (text.length > MAX) return fail(422, `Write at most ${MAX} characters`);
  await db('feedback').insert({ business_id: req.businessId, user_id: req.userId, text });
  later(() => tellAdmins('Message from a seller', `${req.business.name}:\n${text}`).catch((err) => console.error('Admin message error:', err.message)));
  return ok({}, 201);
}, 'Your message could not be sent. Please try again.');
