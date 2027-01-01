'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import AuthLayout from '@/components/AuthLayout';
import Loading from '@/components/Loading';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import { rememberPlace } from '@/lib/lastPlace';

const CAN = ['See and answer chats', 'Confirm orders and appointments', 'Keep products and prices up to date'];

/** Where the link leads that an owner sends to a helper. */
function Join() {
  const code = useSearchParams().get('code') || '';
  const { user, loading, logout } = useAuth();
  const [shop, setShop] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/team/join?code=${encodeURIComponent(code)}`).then(({ data }) => setShop(data.data.shop))
      .catch((err) => setError(err.response?.data?.error || 'This page could not load. Check your internet and try again.'));
  }, [code]);

  const join = async () => {
    setBusy(true);
    setError('');
    try {
      await api.post('/team/join', { code });
      window.location.href = '/dashboard'; // loads the shop
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  if (loading || (!shop && !error)) return <Loading />;
  return (
    <AuthLayout
      title={shop ? `Help at ${shop}` : 'Invitation'}
      subtitle={shop ? 'You are invited to answer customers of this shop.' : 'Ask the owner of the shop for a new link.'}
      error={error}
      footer={user && <>Signed in as {user.email || user.name}. <button type="button" className="au-linklike" onClick={logout}>Log out</button></>}
      panelTitle={<>Welcome to<br />the Team</>}
      panelText="As a helper, you can:"
      panel={<ol className="au-steps">{CAN.map((text, i) => <li key={text}><span>{i + 1}</span><div><b>{text}</b></div></li>)}</ol>}
    >
      {shop && (user
        ? <button type="button" className="lp-btn lp-btn--blue au-submit" disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join'}</button>
        : (
          <>
            <Link className="lp-btn lp-btn--blue au-submit" href="/register" onClick={rememberPlace}>Create an account</Link>
            <Link className="lp-btn lp-btn--white au-submit" href="/login" onClick={rememberPlace}>I have an account</Link>
          </>
        ))}
    </AuthLayout>
  );
}

export default function JoinPage() {
  return <Suspense fallback={<Loading />}><Join /></Suspense>;
}
