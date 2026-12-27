import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../lib/api';
import AuthLayout, { AuthField, AuthSubmit, ResetSteps } from '../components/AuthLayout';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/forgot-password', { email });
      setSentTo(email);
    } catch (err) {
      setError(err.response?.data?.error || 'The link could not be sent. Please try again.');
    }
    setLoading(false);
  };

  return (
    <AuthLayout
      title={sentTo ? 'Check your email' : 'Forgot your password?'}
      subtitle={sentTo
        ? <>If <strong>{sentTo}</strong> has an account, a link is on its way. It works once, for one hour.</>
        : 'Enter your email and we will send you a link to choose a new one.'}
      error={error}
      footer={<>Remembered it? <Link to="/login">Sign in</Link></>}
      panelTitle={<>Back to Your<br />Customers Soon</>}
      panelText="Your assistant keeps answering while you reset your password."
      panel={<ResetSteps current={sentTo ? 2 : 1} />}
    >
      {sentTo ? (
        <div className="au-sent">
          <p>Nothing there after a few minutes? Look in your spam folder, or check that the address is right.</p>
          <button type="button" className="au-demo" onClick={() => setSentTo('')}>Try again</button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <AuthField label="Email address" type="email" name="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@business.com" autoComplete="email" autoFocus />
          <AuthSubmit loading={loading} loadingText="Sending…">Send reset link</AuthSubmit>
        </form>
      )}
    </AuthLayout>
  );
}
