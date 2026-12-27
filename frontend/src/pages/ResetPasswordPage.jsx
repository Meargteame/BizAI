import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../lib/api';
import AuthLayout, { AuthField, AuthSubmit, ResetSteps } from '../components/AuthLayout';

export default function ResetPasswordPage() {
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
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
      navigate('/login', { replace: true, state: { passwordChanged: true } });
    } catch (err) {
      setError(err.response?.data?.error || 'Your password could not be changed. Please try again.');
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={token ? 'Choose a new password' : 'This link is not complete'}
      subtitle={token ? 'You will be signed out on all your devices.' : 'Open the link from the email again, or ask for a new one.'}
      error={error}
      footer={<>Need a new link? <Link to="/forgot-password">Send another</Link></>}
      panelTitle={<>One Last<br />Step</>}
      panelText="Then sign in and see who needs you."
      panel={<ResetSteps current={3} />}
    >
      {token && (
        <form onSubmit={submit}>
          <AuthField label="New password" hint="Use at least 8 characters." type="password" name="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Choose a password" autoComplete="new-password" autoFocus />
          <AuthSubmit loading={loading} loadingText="Saving…">Change password</AuthSubmit>
        </form>
      )}
    </AuthLayout>
  );
}
