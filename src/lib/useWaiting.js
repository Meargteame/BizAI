import { useSyncExternalStore } from 'react';
import api from './api';
import usePolling from './usePolling';

// Kept outside React: every page has its own Layout, and the number should not
// disappear when the owner goes from one page to another.
let counts = { waiting: 0, newOrders: 0 };
const listeners = new Set();
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function setCounts(next) {
  if (next.waiting === counts.waiting && next.newOrders === counts.newOrders) return;
  counts = next;
  listeners.forEach((l) => l());
}

export const setWaiting = (waiting) => setCounts({ ...counts, waiting });

/** How many customers are waiting for the owner. */
export const useWaiting = () => useSyncExternalStore(subscribe, () => counts.waiting, () => 0);

/** How many orders the owner has to confirm. */
export const useNewOrders = () => useSyncExternalStore(subscribe, () => counts.newOrders, () => 0);

export async function refreshWaiting() {
  try {
    const { data } = await api.get('/analytics/waiting');
    setCounts({ waiting: data.data.waiting, newOrders: data.data.new_orders });
  } catch { /* keep the last known numbers */ }
}

export function useWaitingPolling() {
  usePolling(refreshWaiting, 30000);
}
