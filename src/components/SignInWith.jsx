import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import api from '@/lib/api';
import { SendIcon } from './icons/Icons';

export const PROVIDER_NAMES = { google: 'Google', telegram: 'Telegram' };

const PROBLEMS = {
  ended: 'You were signed out because it has been a while, or because your password was changed. Please sign in again.',
  cancelled: 'You did not finish signing in. Please try again.',
  expired: 'That took too long or was opened in another browser. Please try again.',
  failed: 'Signing in did not work. Please try again in a moment.',
  'email-taken': 'There is already an account with this email. Sign in with your password, then connect Google in Settings under Account.',
  'used-elsewhere': 'This is already connected to another Sellumi.ai account, or you have connected a different one. Disconnect that first.',
};
export const problemText = (code) => (code ? PROBLEMS[code] || PROBLEMS.failed : '');

export function useProviders() {
  const [providers, setProviders] = useState([]);
  useEffect(() => { api.get('/auth/providers').then(({ data }) => setProviders(data.data)).catch(() => { /* email still works */ }); }, []);
  return providers;
}

/** Leaves this page for Google or Telegram. */
export async function goToProvider(provider, connect = false) {
  const { data } = await api.post(`/auth/${provider}/start`, { connect });
  window.location.href = data.data.url;
}

const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 32 47 24.6z" />
    <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
  </svg>
);
export const ProviderMark = ({ provider }) => (provider === 'google' ? <GoogleMark /> : <SendIcon size={17} />);

/** Why someone was sent back. Needs a Suspense around it. */
export const SignInProblemNote = () => {
  const text = problemText(useSearchParams().get('problem'));
  return text && <div className="au-error" role="alert">{text}</div>;
};

/** Buttons above the email form. Shows nothing when none is set up. */
export default function SignInWith({ onError }) {
  const providers = useProviders();
  const [going, setGoing] = useState(false);
  if (!providers.length) return null;
  const go = async (provider) => {
    setGoing(true);
    try {
      await goToProvider(provider);
    } catch (err) {
      setGoing(false);
      onError(err.response?.data?.error || PROBLEMS.failed);
    }
  };
  return (
    <div className="au-with">
      {providers.map((p) => (
        <button key={p} type="button" disabled={going} onClick={() => go(p)}><ProviderMark provider={p} />Continue with {PROVIDER_NAMES[p]}</button>
      ))}
      <p>or use your email</p>
    </div>
  );
}
