import { Suspense } from 'react';
import Loading from '@/components/Loading';
import ProtectedRoute from '@/components/ProtectedRoute';

export const metadata = { title: 'Admin — Sellumi.ai', robots: { index: false } };

/** The app of the people who run Sellumi.ai. They do not need a shop of their own. */
export default function Layout({ children }) {
  return <Suspense fallback={<Loading />}><ProtectedRoute requireBusiness={false}>{children}</ProtectedRoute></Suspense>;
}
