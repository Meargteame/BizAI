'use client';

import Loading from '@/components/Loading';
import Redirect from '@/components/Redirect';
import { useAuth } from '@/contexts/AuthContext';

export default function ProtectedRoute({ children, requireBusiness = true }) {
  const { user, business, loading } = useAuth();

  if (loading) return <Loading />;

  if (!user) return <Redirect to="/login" />;

  if (requireBusiness && !business) return <Redirect to="/onboarding" />;

  return children;
}
