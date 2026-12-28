import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Sends the visitor to another page as soon as it is shown. */
export default function Redirect({ to }) {
  const router = useRouter();
  useEffect(() => router.replace(to), [router, to]);
  return null;
}
