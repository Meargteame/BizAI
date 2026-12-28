import { fail, route } from '#server/http.js';
import { resetLimit } from '#server/lib/resetLimit.js';
import { resetPassword } from '#server/services/passwordReset.js';
import * as check from '#server/validate.js';

export const POST = route(resetLimit('reset-password', 30), check.fields({
  token: check.text({ max: 200 }, 'This link is not complete. Please open it from the email again.'),
  password: check.password('Password', 8),
}), async (req) => {
  if (!(await resetPassword(req.body.token, req.body.password))) {
    return fail(400, 'This link was already used or is too old. Please ask for a new one.');
  }
  return Response.json({ success: true });
}, 'Something went wrong. Please try again.');
