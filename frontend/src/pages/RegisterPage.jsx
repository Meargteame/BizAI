import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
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
      navigate('/onboarding');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Registration failed');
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

        <h1 className="bz-auth-title">Create your account</h1>
        <p className="bz-auth-subtitle">Set up your AI business assistant in minutes</p>

        {error && <div className="bz-error-box" style={{ marginBottom: 16 }}>⚠ {error}</div>}

        <form className="bz-auth-form" onSubmit={submit}>
          <div className="bz-form-group">
            <label className="bz-label">Full name</label>
            <input
              className="bz-input"
              name="name"
              value={form.name}
              onChange={handle}
              placeholder="Abebe Bikila"
              required
              autoFocus
            />
          </div>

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
              placeholder="Min. 8 characters"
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
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="bz-auth-link">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
