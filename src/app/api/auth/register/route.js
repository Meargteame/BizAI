import bcrypt from 'bcryptjs';
import db from '#server/db/connection.js';
import { createToken } from '#server/auth.js';
import { fail, ok, route } from '#server/http.js';
import * as check from '#server/validate.js';

export const POST = route(check.fields({
  name: check.text({ min: 2, max: 100 }, 'Name is required', 'Name must be between 2 and 100 characters'),
  email: check.email,
  password: check.password('Password', 8),
}), async (req) => {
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

  return ok({ user: { id: user.id, name: user.name, email: user.email, created_at: user.created_at }, token }, 201);
}, 'Something went wrong. Please try again.');
