import { fail, ok, route } from '#server/http.js';
import { later } from '#server/lib/later.js';
import { resetLimit } from '#server/lib/resetLimit.js';
import { canSendMail } from '#server/services/mail.js';
import { sendResetLink } from '#server/services/passwordReset.js';
import * as check from '#server/validate.js';

const perAddress = resetLimit('forgot-password', 30);
const perAccount = resetLimit('forgot-password-email', 5, (req) => req.body.email);

export const POST = route(perAddress, check.fields({ email: check.email }), perAccount, (req) => {
  if (!canSendMail()) return fail(503, 'Password reset is not available right now. Please contact support.');
  // Answers at once and always the same, so nobody can find out who has an account.
  later(() => sendResetLink(req.body.email).catch((err) => console.error('Password reset email error:', err.message)));
  return ok({ message: 'If this email has an account, a reset link is on its way.' });
});
