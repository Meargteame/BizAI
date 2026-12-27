import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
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
      setError(err.response?.data?.error || err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bz-auth-page">
      <div className="bz-auth-card">
        <div className="bz-auth-logo">
          <div className="bz-auth-logo-mark">B</div>
          <span className="bz-auth-logo-name">BizAI</span>
        </div>

        <h1 className="bz-auth-title">Welcome back</h1>
        <p className="bz-auth-subtitle">Sign in to your business dashboard</p>

        {error && <div className="bz-error-box" style={{ marginBottom: 16 }}>⚠ {error}</div>}

        <form className="bz-auth-form" onSubmit={submit}>
          <div className="bz-form-group">
            <label className="bz-label">Email address</label>
            <input
              className="bz-input"
              type="email"
              name="email"
              value={form.email}
              onChange={handle}
              placeholder="you@business.com"
              required
              autoFocus
            />
          </div>

          <div className="bz-form-group">
            <label className="bz-label">Password</label>
            <input
              className="bz-input"
              type="password"
              name="password"
              value={form.password}
              onChange={handle}
              placeholder="••••••••"
              required
            />
          </div>

          <button
            type="submit"
            className="bz-btn bz-btn--primary bz-btn--lg bz-btn--full"
            disabled={loading}
            style={{ marginTop: 4 }}
          >
            {loading ? <span className="bz-spinner" /> : null}
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="bz-auth-link">
          Don't have an account? <Link to="/register">Create one free</Link>
        </p>

        <div className="bz-sep" />
        <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
          Demo: <strong style={{ color: 'var(--text-secondary)' }}>demo@bizai.et</strong> / <strong style={{ color: 'var(--text-secondary)' }}>Password123!</strong>
        </p>
      </div>
    </div>
  );
}
