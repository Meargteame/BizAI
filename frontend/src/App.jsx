import React, { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import { previewMode, startPreview } from './lib/preview';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import OnboardingPage from './pages/OnboardingPage';
import DashboardPage from './pages/DashboardPage';
import ProductsPage from './pages/ProductsPage';
import LeadsPage from './pages/LeadsPage';
import AIChatPage from './pages/AIChatPage';
import AppointmentsPage from './pages/AppointmentsPage';
import ConversationsPage from './pages/ConversationsPage';
import SettingsPage from './pages/SettingsPage';
import IntegrationsPage from './pages/IntegrationsPage';
import PublicWidgetPage from './pages/PublicWidgetPage';

// Development only: production builds leave these out
const PreviewBar = import.meta.env.DEV && previewMode ? lazy(() => import('./dev/PreviewBar')) : null;

function StartPreview({ mode }) {
  useEffect(() => startPreview(mode), [mode]);
  return null;
}

/** Visitors see the landing page; signed-in owners go straight to their work. */
function Root() {
  const { user, business, loading } = useAuth();
  if (loading) return <div className="bz-loading-page"><div className="bz-spinner bz-spinner--lg" /></div>;
  if (!user) return <LandingPage />;
  if (!business) return <Navigate to="/onboarding" replace />;
  return <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <>
    {PreviewBar && <Suspense><PreviewBar /></Suspense>}
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      {import.meta.env.DEV && <Route path="/preview" element={<StartPreview mode="owner" />} />}
      {import.meta.env.DEV && <Route path="/preview/setup" element={<StartPreview mode="new" />} />}
      <Route path="/c/:slug" element={<PublicWidgetPage />} />

      {/* Onboarding (requires auth, no business yet) */}
      <Route path="/onboarding" element={
        <ProtectedRoute requireBusiness={false}>
          <OnboardingPage />
        </ProtectedRoute>
      } />

      {/* Protected app routes */}
      <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="/ai" element={<ProtectedRoute><AIChatPage /></ProtectedRoute>} />
      <Route path="/leads" element={<ProtectedRoute><LeadsPage /></ProtectedRoute>} />
      <Route path="/appointments" element={<ProtectedRoute><AppointmentsPage /></ProtectedRoute>} />
      <Route path="/products" element={<ProtectedRoute><ProductsPage /></ProtectedRoute>} />
      <Route path="/conversations" element={<ProtectedRoute><ConversationsPage /></ProtectedRoute>} />
      <Route path="/integrations" element={<ProtectedRoute><IntegrationsPage /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />

      {/* Root */}
      <Route path="/" element={<Root />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
