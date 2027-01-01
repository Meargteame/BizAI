/**
 * Remembers in this browser which chat a customer has with a shop, so that
 * they find it again. The browser may refuse to keep anything, for example in
 * a private window: then the chat lasts as long as the page.
 */
const MAX_AGE_DAYS = 30;
const keyOf = (slug) => `bizai_chat_${slug}`;

export function savedChat(slug) {
  try {
    const { id, at } = JSON.parse(localStorage.getItem(keyOf(slug))) || {};
    return id && Date.now() - at < MAX_AGE_DAYS * 24 * 60 * 60 * 1000 ? id : null;
  } catch {
    return null;
  }
}

export function saveChat(slug, id) {
  try { localStorage.setItem(keyOf(slug), JSON.stringify({ id, at: Date.now() })); } catch { /* not allowed */ }
}

export function forgetChat(slug) {
  try { localStorage.removeItem(keyOf(slug)); } catch { /* not allowed */ }
}
