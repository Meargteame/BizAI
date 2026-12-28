import { Suspense } from 'react';
import Loading from '@/components/Loading';
import ProtectedRoute from '@/components/ProtectedRoute';

/** Every page in this folder needs an owner who is signed in and has a business. */
export default function OwnerLayout({ children }) {
  return <Suspense fallback={<Loading />}><ProtectedRoute>{children}</ProtectedRoute></Suspense>;
}
