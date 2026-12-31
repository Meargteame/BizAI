import bcrypt from 'bcryptjs';
import db from '#server/db/connection.js';
import { createToken } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { rateLimit } from '#server/rateLimit.js';
import * as check from '#server/validate.js';

// Slows password guessing. Only failed attempts count, per account and address.
const loginLimit = rateLimit({
  name: 'login',
  windowMs: 15 * 60 * 1000,
  max: 10,
  failuresOnly: true,
  key: (req) => `${req.ip}|${req.body.email}`,
  message: 'Too many failed login attempts. Please try again in 15 minutes.',
});

export const POST = route(check.fields({ email: check.email, password: check.password('Password') }), loginLimit, async (req) => {
  const { email, password } = req.body;

  const user = await db('users').where({ email: email.toLowerCase().trim() }).first();
  if (!user?.password_hash) { // or an account that only signs in with Google or Telegram
    return fail(401, 'Invalid email or password');
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    return fail(401, 'Invalid email or password');
  }

  const token = createToken(user.id);

  // Check if user has a business
  const membership = await db('business_members').where({ user_id: user.id }).first();

  return ok({
    user: { id: user.id, name: user.name, email: user.email, created_at: user.created_at },
    token,
    hasBusiness: !!membership,
  });
}, 'Something went wrong. Please try again.');
