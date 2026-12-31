'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Loading from '@/components/Loading';
import Offline from '@/components/Offline';
import Redirect from '@/components/Redirect';
import { useAuth } from '@/contexts/AuthContext';
import { rememberPlace } from '@/lib/lastPlace';

function ToLogin({ ended }) {
  const router = useRouter();
  useEffect(() => {
    rememberPlace(); // such as the chat a Telegram alert points to
    router.replace(ended ? '/login?problem=ended' : '/login');
  }, [router, ended]);
  return null;
}

export default function ProtectedRoute({ children, requireBusiness = true }) {
  const { user, business, loading, problem } = useAuth();

  if (loading) return <Loading />;

  if (problem === 'offline') return <Offline />;

  if (!user) return <ToLogin ended={problem === 'ended'} />;

  if (requireBusiness && !business) return <Redirect to="/onboarding" />;

  return children;
}
