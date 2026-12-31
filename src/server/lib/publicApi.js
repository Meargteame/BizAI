/** What the routes for customers share. */
import config from '../config.js';
import { rateLimit } from '../rateLimit.js';
import { networkOf } from './visitor.js';

export const MAX_MESSAGE_LENGTH = 4000;

// Column sizes for contact details typed by customers. Notes have none, but
// anybody can send them, and they must not fill the database.
const CONTACT_LIMITS = {
  name: 255, customer_name: 255, phone: 50, customer_phone: 50, email: 255, customer_email: 255,
  service: 255, service_name: 255, notes: 2000,
};

/** Returns an error message for the first unusable contact field, or null. */
export function findContactError(body) {
  for (const [field, max] of Object.entries(CONTACT_LIMITS)) {
    const value = body[field];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'string' || value.length > max) {
      return `${field.replace(/_/g, ' ')} must be text of at most ${max} characters`;
    }
  }
  return null;
}

/** Step: at most `max` requests a minute from one network. */
export const visitorLimit = (name, max) => rateLimit({
  name,
  windowMs: 60 * 1000,
  max,
  key: (req) => networkOf(req.ip),
  message: 'Too many requests. Please try again shortly.',
});

export const publicLimit = visitorLimit('public', config.publicRateLimitPerMinute);

/** Opening a shop's page is cheap, and many phones can share one mobile address. */
export const pageLimit = visitorLimit('public-page', config.publicRateLimitPerMinute * 5);
