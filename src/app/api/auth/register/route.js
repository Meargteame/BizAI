import bcrypt from 'bcryptjs';
import db from '#server/db/connection.js';
import { createToken } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import { networkOf } from '#server/lib/visitor.js';
import { rateLimit } from '#server/rateLimit.js';
import * as check from '#server/validate.js';

// Every new shop gets its own daily AI budget, so accounts must not be free to
// make by the hundred. Many phones can share one address on a mobile network.
const registerLimit = rateLimit({
  name: 'register',
  windowMs: 60 * 60 * 1000,
  max: 30,
  key: (req) => networkOf(req.ip),
  message: 'Too many new accounts from your network. Please try again in an hour.',
});

export const POST = route(check.fields({
  name: check.text({ min: 2, max: 100 }, 'Name is required', 'Name must be between 2 and 100 characters'),
  email: check.email,
  password: check.password('Password', 8),
}), registerLimit, async (req) => {
  const { name, email, password } = req.body;

  const existing = await db('users').where({ email: email.toLowerCase() }).first();
  if (existing) {
    return fail(409, 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const [user] = await db('users')
    .insert({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password_hash: passwordHash,
    })
    .returning(['id', 'name', 'email', 'created_at']);

  const token = createToken(user.id);

  return ok({ user: { id: user.id, name: user.name, email: user.email, created_at: user.created_at, tour_seen: false }, token }, 201);
}, 'Something went wrong. Please try again.');
