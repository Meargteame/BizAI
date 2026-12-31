'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { takePlace } from '@/lib/lastPlace';
import { startPreview } from '@/lib/preview';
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
      if (result.hasBusiness) {
        router.push(takePlace() || '/dashboard');
      } else {
        router.push('/onboarding');
      }
    } catch (err) {
      const unreachable = !err.response || [502, 503, 504].includes(err.response.status);
      setError(err.response?.data?.error || (!unreachable ? 'Could not sign in. Please try again.'
        : process.env.NODE_ENV === 'development' ? 'The server is not answering, so accounts do not work right now. Use the white button to look around.'
          : 'Sellumi.ai cannot be reached right now. Please try again in a moment.'));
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
        <>
          <div className="au-panel-head"><span className="lp-dot-orb" />Lucy Coffee<small>Example chat</small></div>
          <div className="au-chat">
            <div className="them">Hi, do you deliver to Bole?</div>
            <div className="us">Yes, we deliver to Bole the same day.</div>
            <div className="them">How much is it?</div>
            <div className="us">1 kg of coffee is 850 Birr.</div>
          </div>
        </>
      }
    >
      {/* Development only: never shown in a production build */}
      {process.env.NODE_ENV === 'development' && (
        <>
          <button type="button" className="lp-btn lp-btn--white au-enter" onClick={() => startPreview('owner')}>Open the dashboard now</button>
          <p className="au-or">No account needed, sample data only. Or use your account:</p>
        </>
      )}
      <SignInWith onError={setError} />
      <form onSubmit={submit}>
        <AuthField label="Email address" type="email" name="email" value={form.email} onChange={handle} placeholder="you@business.com" autoComplete="email" autoFocus={!process.env.NODE_ENV === 'development'} />
        <AuthField label="Password" type="password" name="password" value={form.password} onChange={handle} placeholder="Your password" autoComplete="current-password" />
        <Link href="/forgot-password" className="au-forgot">Forgot password?</Link>
        <AuthSubmit loading={loading} loadingText="Signing in…">Sign in</AuthSubmit>
      </form>
    </AuthLayout>
  );
}
