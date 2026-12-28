import { useCallback, useEffect, useRef, useState } from 'react';
import api from './api';

/**
 * Loads `url` now and whenever it changes. The previous data stays while new
 * data is on its way, so the page does not jump.
 */
export default function useLoad(url) {
  const [state, setState] = useState({ data: null, loading: true, failed: false });
  const latest = useRef(url);

  const reload = useCallback(async () => {
    latest.current = url;
    setState((s) => ({ ...s, loading: true }));
    try {
      const { data } = await api.get(url);
      if (latest.current === url) setState({ data: data.data, loading: false, failed: false });
    } catch {
      if (latest.current === url) setState((s) => ({ ...s, loading: false, failed: true }));
    }
  }, [url]);

  useEffect(() => { reload(); }, [reload]);

  const setData = useCallback((change) => setState((s) => ({ ...s, data: change(s.data) })), []);
  return { ...state, reload, setData };
}
