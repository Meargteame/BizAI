import { useSyncExternalStore } from 'react';
import api from './api';
import usePolling from './usePolling';

// Kept outside React: every page has its own Layout, and the number should not
// disappear when the owner goes from one page to another.
let waiting = 0;
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setWaiting(count) {
  if (count === waiting) return;
  waiting = count;
  listeners.forEach((l) => l());
}

/** How many customers are waiting for the owner. */
export const useWaiting = () => useSyncExternalStore(subscribe, () => waiting, () => 0);

export function useWaitingPolling() {
  usePolling(async () => {
    try {
      const { data } = await api.get('/analytics/waiting');
      setWaiting(data.data.waiting);
    } catch { /* keep the last known number */ }
  }, 30000);
}
