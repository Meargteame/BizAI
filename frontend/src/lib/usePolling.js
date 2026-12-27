import { useEffect, useRef } from 'react';

/**
 * Runs `task` now and then every `interval` ms, only while the page is
 * visible. The next run waits for the previous one, so slow connections do not
 * pile up requests.
 */
export default function usePolling(task, interval) {
  const latest = useRef(task);
  useEffect(() => { latest.current = task; });

  useEffect(() => {
    let timer;
    let stopped = false;
    const tick = async () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') await latest.current();
      if (!stopped) {
        clearTimeout(timer);
        timer = setTimeout(tick, interval);
      }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [interval]);
}
