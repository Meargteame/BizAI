import test from 'node:test';
import assert from 'node:assert';
import { channelLabel } from '../../src/lib/format.js';
import { forgetPlace, rememberPlace, takePlace } from '../../src/lib/lastPlace.js';

test('leads from the contact form are shown as coming from the chat page', () => {
  assert.strictEqual(channelLabel('web_form'), 'Chat page');
});

test('the page an owner wanted is remembered through signing in, once', () => {
  const store = new Map();
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const open = (pathname, search = '') => { globalThis.window = { location: { pathname, search } }; };

  open('/conversations', '?chat=7');
  rememberPlace();
  open('/login', '?problem=ended');
  rememberPlace(); // a late answer must not send them back to the login
  assert.strictEqual(takePlace(), '/conversations?chat=7');
  assert.strictEqual(takePlace(), null);

  open('/leads');
  rememberPlace();
  forgetPlace(); // logged out
  rememberPlace();
  assert.strictEqual(takePlace(), null);
});
