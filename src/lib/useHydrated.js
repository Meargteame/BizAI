import { useSyncExternalStore } from 'react';

const never = () => () => {};

/** False in the HTML from the server, true once the page has come to life in the browser. */
export default function useHydrated() {
  return useSyncExternalStore(never, () => true, () => false);
}
