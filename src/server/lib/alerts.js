/**
 * Logs a problem and emails ALERT_EMAIL, so that a broken server is noticed
 * before a customer complains. The email never has personal data: an error's
 * message can quote what a customer wrote, so it stays in the server's log.
 */
import config from '../config.js';
import { isMailConfigured, sendMail } from '../services/mail.js';
import { later } from './later.js';

const HOUR = 60 * 60 * 1000;
const MAX_PER_HOUR = 5;

// Shared by every copy of this file; Next.js can load it more than once.
const state = globalThis.__bizaiAlerts ??= { sentAt: new Map(), repeats: new Map() };

function describe(err) {
  if (!(err instanceof Error)) return String(err);
  const lines = (err.stack || '').split('\n').map((line) => line.trim()).filter((line) => line.startsWith('at '));
  const ours = lines.filter((line) => !/node_modules|node:/.test(line));
  const places = (ours.length ? ours : lines).slice(0, 6);
  return [[err.name, err.code].filter(Boolean).join(' '), ...places].join('\n');
}

/** Each kind of problem at most once an hour, and a few emails in total. */
function mayAlert(kind) {
  const now = Date.now();
  for (const [key, at] of state.sentAt) if (now - at >= HOUR) state.sentAt.delete(key);
  if (state.sentAt.has(kind) || state.sentAt.size >= MAX_PER_HOUR) {
    state.repeats.set(kind, (state.repeats.get(kind) || 0) + 1);
    return false;
  }
  state.sentAt.set(kind, now);
  return true;
}

/**
 * `where` says what failed, such as "POST /api/leads". `err` is an Error, or a
 * short text without personal data. Never throws and never waits.
 */
export function reportProblem(where, err) {
  console.error(`${where} error:`, err);
  if (!config.alertEmail || !isMailConfigured()) return;
  const kind = `${where} ${err instanceof Error ? `${err.name} ${err.code || ''}` : err}`;
  if (!mayAlert(kind)) return;
  const repeats = state.repeats.get(kind) || 0;
  state.repeats.delete(kind);
  later(() => sendMail({
    to: config.alertEmail,
    subject: `Sellumi problem: ${where}`,
    text: `${where}\n${new Date().toISOString()}\n\n${describe(err)}\n${repeats ? `\nThis happened ${repeats} more time(s) since the last email about it.\n` : ''}
The server's log has the details. You get at most one email an hour about the same problem.`,
  }).catch((mailError) => console.error('The alert email could not be sent:', mailError.message)));
}
