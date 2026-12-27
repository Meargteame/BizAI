import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export default function ProtectedRoute({ children, requireBusiness = true }) {
  const { user, business, loading } = useAuth();

  if (loading) {
    return (
      <div className="bz-loading-page">
        <div className="bz-spinner bz-spinner--lg" />
        <span>Loading…</span>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (requireBusiness && !business) return <Navigate to="/onboarding" replace />;

  return children;
}
