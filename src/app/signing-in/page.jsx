'use client';

import { useEffect, useRef } from 'react';
import api from '@/lib/api';
import Loading from '@/components/Loading';

/** People arrive here from Google or Telegram. */
export default function SigningInPage() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // it works only once
    started.current = true;
    api.post('/auth/session').then(({ data }) => {
      localStorage.setItem('bizai_token', data.data.token);
      window.location.replace('/'); // on to the dashboard, or the setup for new people
    }).catch(() => window.location.replace('/login?problem=expired'));
  }, []);
  return <Loading />;
}
