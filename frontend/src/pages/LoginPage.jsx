import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { startPreview } from '../lib/preview';
import AuthLayout, { AuthField, AuthSubmit } from '../components/AuthLayout';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const passwordChanged = useLocation().state?.passwordChanged;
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
        navigate('/dashboard');
      } else {
        navigate('/onboarding');
      }
    } catch (err) {
      const unreachable = !err.response || [502, 503, 504].includes(err.response.status);
      setError(err.response?.data?.error || (!unreachable ? 'Could not sign in. Please try again.'
        : import.meta.env.DEV ? 'The backend is not running, so accounts do not work yet. Use the white button to look around.'
          : 'BizAI cannot be reached right now. Please try again in a moment.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to see your chats, leads and appointments."
      error={error}
      notice={passwordChanged && !error && 'Your password was changed. Sign in with the new one.'}
      footer={<>New to BizAI? <Link to="/register">Create an account</Link></>}
      panelTitle={<>Always There for<br />Your Customers</>}
      panelText="BizAI answers while you are busy. Sign in to see who needs you."
      panel={
        <>
          <div className="au-panel-head"><span className="lp-dot-orb" />Lucy Coffee<small>Example chat</small></div>
          <div className="au-chat">
            <div className="them">Hi, do you deliver to Bole?</div>
            <div className="us">Yes, we deliver to Bole the same day.</div>
            <div className="them" lang="am">ዋጋው ስንት ነው?</div>
            <div className="us" lang="am">1 ኪሎ ቡና 850 ብር ነው።</div>
          </div>
        </>
      }
    >
      {/* Development only: never shown in a production build */}
      {import.meta.env.DEV && (
        <>
          <button type="button" className="lp-btn lp-btn--white au-enter" onClick={() => startPreview('owner')}>Open the dashboard now</button>
          <p className="au-or">No account needed, sample data only. Or use your account:</p>
        </>
      )}
      <form onSubmit={submit}>
        <AuthField label="Email address" type="email" name="email" value={form.email} onChange={handle} placeholder="you@business.com" autoComplete="email" autoFocus={!import.meta.env.DEV} />
        <AuthField label="Password" type="password" name="password" value={form.password} onChange={handle} placeholder="Your password" autoComplete="current-password" />
        <Link to="/forgot-password" className="au-forgot">Forgot password?</Link>
        <AuthSubmit loading={loading} loadingText="Signing in…">Sign in</AuthSubmit>
      </form>
    </AuthLayout>
  );
}
