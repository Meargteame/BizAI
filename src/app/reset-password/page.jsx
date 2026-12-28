'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api from '@/lib/api';
import AuthLayout, { AuthField, AuthSubmit, ResetSteps } from '@/components/AuthLayout';

const onHashChange = (callback) => {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
};

export default function ResetPasswordPage() {
  // Only the browser knows the part after "#": it is never sent to the server.
  const token = useSyncExternalStore(onHashChange, () => window.location.hash.slice(1), () => null);
  const incomplete = token === '';
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      localStorage.removeItem('bizai_token'); // every old session has ended
      router.replace('/login?password-changed');
    } catch (err) {
      setError(err.response?.data?.error || 'Your password could not be changed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={incomplete ? 'This link is not complete' : 'Choose a new password'}
      subtitle={incomplete ? 'Open the link from the email again, or ask for a new one.' : 'You will be signed out on all your devices.'}
      error={error}
      footer={<>Need a new link? <Link href="/forgot-password">Send another</Link></>}
      panelTitle={<>One Last<br />Step</>}
      panelText="Then sign in and see who needs you."
      panel={<ResetSteps current={3} />}
    >
      {!incomplete && (
        <form onSubmit={submit}>
          <AuthField label="New password" hint="Use at least 8 characters." type="password" name="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Choose a password" autoComplete="new-password" autoFocus />
          <AuthSubmit loading={loading} loadingText="Saving…">Change password</AuthSubmit>
        </form>
      )}
    </AuthLayout>
  );
}
