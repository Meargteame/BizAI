'use client';

import { useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import LandingPage from './LandingPage';
import Loading from './Loading';
import Offline from './Offline';
import Redirect from './Redirect';

/** Visitors see the landing page; signed-in owners go straight to their work. */
export default function Home() {
  const { user, business, loading, problem } = useAuth();

  useEffect(() => {
    if (!loading && !user) delete document.documentElement.dataset.checking; // the old session has ended
  }, [loading, user]);

  if (user) {
    return <><Loading /><Redirect to={business ? '/dashboard' : '/onboarding'} /></>;
  }
  if (problem === 'offline') return loading ? <Loading /> : <Offline />;
  return <div className="lp-home"><LandingPage /></div>;
}
