import ProtectedRoute from '@/components/ProtectedRoute';

export default function OnboardingLayout({ children }) {
  return <ProtectedRoute requireBusiness={false}>{children}</ProtectedRoute>;
}
