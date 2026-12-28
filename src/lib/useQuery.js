import { useCallback } from 'react';
import { useSearchParams } from 'next/navigation';

/**
 * The page's settings in the address, such as ?status=new, and a function that
 * changes some of them. An empty value removes one. With `replace`, the back
 * button skips the change. Nothing is loaded again.
 */
export default function useQuery() {
  const params = useSearchParams();

  const change = useCallback((changes, { replace = false } = {}) => {
    const next = new URLSearchParams(window.location.search);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    const url = next.size ? `?${next}` : window.location.pathname;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
  }, []);

  return [params, change];
}
