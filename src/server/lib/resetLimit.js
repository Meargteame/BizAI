import { rateLimit } from '../rateLimit.js';

/** Step: limits for the password reset pages, per hour. */
export const resetLimit = (name, max, key) => rateLimit({
  name, windowMs: 60 * 60 * 1000, max, key, message: 'Too many attempts. Please try again in an hour.',
});
