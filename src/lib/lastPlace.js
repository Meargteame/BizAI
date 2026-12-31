const KEY = 'bizai_last_place';
let left = false;

/** Remembers the open page while the owner signs in again. Kept in this tab only. */
export function rememberPlace() {
  const { pathname, search } = window.location;
  if (left || pathname === '/login') return;
  try {
    sessionStorage.setItem(KEY, pathname + search);
  } catch { /* they start at the dashboard */ }
}

/** The remembered page, once. */
export function takePlace() {
  try {
    const place = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return place;
  } catch {
    return null;
  }
}

/** After "Log out", the next person to sign in must not land on this one's page. */
export function forgetPlace() {
  left = true;
  takePlace();
}
