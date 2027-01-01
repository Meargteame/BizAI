'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { takePlace } from '@/lib/lastPlace';
import SignInWith from '@/components/SignInWith';
import AuthLayout, { AuthField, AuthSubmit } from '@/components/AuthLayout';
import { BriefcaseIcon, PackageIcon, SendIcon } from '@/components/icons/Icons';

const STEPS = [
  { icon: BriefcaseIcon, title: 'Describe your business', text: 'Location, phone and opening hours' },
  { icon: PackageIcon, title: 'Add what you sell', text: 'Products and prices in Birr' },
  { icon: SendIcon, title: 'Share your chat page', text: 'Send the link or connect Telegram' },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handle = (e) => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      await register(form.name, form.email, form.password);
      const place = takePlace();
      router.push(place?.startsWith('/join') ? place : '/onboarding');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Set up an assistant that answers your customers for you."
      error={error}
      footer={<>Already have an account? <Link href="/login">Sign in</Link></>}
      panelTitle={<>Three Steps to<br />Your Own Assistant</>}
      panelText="Fill in what customers usually ask about. Sellumi.ai takes it from there."
      panel={
        <ol className="au-steps">
          {STEPS.map(({ icon: Icon, title, text }) => (
            <li key={title}><span><Icon size={17} /></span><div><b>{title}</b><small>{text}</small></div></li>
          ))}
        </ol>
      }
    >
      <SignInWith onError={setError} />
      <form onSubmit={submit}>
        <AuthField label="Full name" name="name" value={form.name} onChange={handle} placeholder="Abebe Bikila" autoComplete="name" autoFocus />
        <AuthField label="Email address" type="email" name="email" value={form.email} onChange={handle} placeholder="you@business.com" autoComplete="email" />
        <AuthField label="Password" hint="Use at least 8 characters." type="password" name="password" value={form.password} onChange={handle} placeholder="Choose a password" autoComplete="new-password" />
        <AuthSubmit loading={loading} loadingText="Creating account…">Create account</AuthSubmit>
        <p className="au-legal">By creating an account you agree to the <Link href="/terms">Terms of Service</Link>. See also <Link href="/privacy">how Sellumi.ai handles your data</Link>.</p>
      </form>
    </AuthLayout>
  );
}
