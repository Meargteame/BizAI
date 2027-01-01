'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { takePlace } from '@/lib/lastPlace';
import SignInWith, { SignInProblemNote } from '@/components/SignInWith';
import AuthLayout, { AuthField, AuthNotice, AuthSubmit } from '@/components/AuthLayout';

/** Shown after someone has chosen a new password. */
function PasswordChanged() {
  return useSearchParams().has('password-changed') && <AuthNotice>Your password was changed. Sign in with the new one.</AuthNotice>;
}

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handle = (e) => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await login(form.email, form.password);
      router.push(takePlace() || (result.hasBusiness ? '/dashboard' : '/onboarding')); // the place can be an invitation to a shop
    } catch (err) {
      const unreachable = !err.response || [502, 503, 504].includes(err.response.status);
      setError(err.response?.data?.error
        || (unreachable ? 'Sellumi.ai cannot be reached right now. Please try again in a moment.' : 'Could not sign in. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to see your chats, leads and appointments."
      error={error}
      notice={!error && <Suspense><PasswordChanged /><SignInProblemNote /></Suspense>}
      footer={<>New to Sellumi.ai? <Link href="/register">Create an account</Link></>}
      panelTitle={<>Always There for<br />Your Customers</>}
      panelText="Sellumi.ai answers while you are busy. Sign in to see who needs you."
      panel={
        <ol className="au-steps">
          {[['A customer asks', 'In Telegram or on your shop page'], ['Sellumi.ai answers', 'From your own products and prices'], ['You see who needs you', 'Orders, leads and bookings in one place']].map(([title, text], i) => (
            <li key={title}><span>{i + 1}</span><div><b>{title}</b><small>{text}</small></div></li>
          ))}
        </ol>
      }
    >
      <SignInWith onError={setError} />
      <form onSubmit={submit}>
        <AuthField label="Email address" type="email" name="email" value={form.email} onChange={handle} placeholder="you@business.com" autoComplete="email" />
        <AuthField label="Password" type="password" name="password" value={form.password} onChange={handle} placeholder="Your password" autoComplete="current-password" />
        <Link href="/forgot-password" className="au-forgot">Forgot password?</Link>
        <AuthSubmit loading={loading} loadingText="Signing in…">Sign in</AuthSubmit>
      </form>
    </AuthLayout>
  );
}
