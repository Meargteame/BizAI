import validator from 'validator';
import { fail } from './http.js';
import { isUuid } from './lib/tenant.js';

class Invalid extends Error {}

/**
 * Step: checks fields of the body and stores the cleaned values. Each check
 * gets a value and returns the clean one, or throws an Invalid with a message.
 */
export const fields = (checks) => (req) => {
  const errors = [];
  for (const [field, check] of Object.entries(checks)) {
    try {
      const value = check(req.body[field]);
      if (value !== undefined) req.body[field] = value;
    } catch (err) {
      if (!(err instanceof Invalid)) throw err;
      errors.push({ field, message: err.message });
    }
  }
  if (!errors.length) return null;
  return fail(422, errors[0].message, { field: errors[0].field, errors });
};

/** Skips a check when the field was not sent. */
export const optional = (check) => (value) => (value === undefined ? undefined : check(value));

/** Text without spaces around it. `messages` are for a missing value and a wrong length. */
export const text = ({ min = 1, max = Infinity }, missing, wrongLength = missing) => (value) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean && min > 0) throw new Invalid(missing);
  if (clean.length < min || clean.length > max) throw new Invalid(wrongLength);
  return clean;
};

/**
 * One spelling for each address, as Gmail ignores dots. Whatever stores or looks
 * up an account's email uses this, or some owners could never sign back in.
 */
export const sameSpelling = (address) => (validator.normalizeEmail(address) || address).toLowerCase();

export const email = (value) => {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!clean) throw new Invalid('Email is required');
  if (!validator.isEmail(clean)) throw new Invalid('Please enter a valid email address');
  return sameSpelling(clean);
};

/** Passwords are kept exactly as typed. */
export const password = (label, min = 1) => (value) => {
  if (typeof value !== 'string' || !value) throw new Invalid(`${label} is required`);
  if (value.length < min) throw new Invalid(`${label} must be at least ${min} characters`);
  return value;
};

/** `label` is, for example, "lead ID". */
export const uuid = (label) => (value) => {
  if (!value) throw new Invalid(`${label[0].toUpperCase()}${label.slice(1)} is required`);
  if (!isUuid(value)) throw new Invalid(`Invalid ${label}`);
  return value;
};

export const oneOf = (options, message) => (value) => {
  if (!options.includes(value)) throw new Invalid(message);
  return value;
};
