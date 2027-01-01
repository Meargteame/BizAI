/**
 * Preview mode: the dashboard with sample data, without signing in or running
 * the backend. It exists only in development. Production builds leave it out,
 * and it never gives access to real data.
 */
const KEY = 'bizai_preview';

export const PREVIEW_SHOP = 'preview-coffee';

const read = () => {
  if ([`/c/${PREVIEW_SHOP}`, `/shop/${PREVIEW_SHOP}`].includes(window.location.pathname)) return 'chat';
  return sessionStorage.getItem(KEY);
};

/** 'owner', 'new' (an owner who has not set up a business), 'chat', or null. */
export const previewMode = process.env.NODE_ENV === 'development' && typeof window !== 'undefined' ? read() : null;

export function startPreview(mode) {
  sessionStorage.setItem(KEY, mode);
  window.location.replace(mode === 'new' ? '/onboarding' : '/dashboard');
}

export function endPreview() {
  sessionStorage.removeItem(KEY);
  window.location.replace('/login');
}
