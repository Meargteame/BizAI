import { after } from 'next/server.js';

/**
 * Runs a task once the answer has been sent. Next.js then keeps the server
 * alive for it, also on hosts that stop servers between requests.
 */
export function later(task) {
  try {
    after(task);
  } catch {
    task(); // outside Next.js, as in the API tests
  }
}
