import { useState } from 'react';
import { ListState } from '@/components/ui/parts';
import { PROVIDER_NAMES, ProviderMark, goToProvider, problemText, useProviders } from '@/components/SignInWith';
import api from '@/lib/api';
import useLoad from '@/lib/useLoad';

/** How the owner signs in. */
export default function AccountTab({ problem }) {
  const { data, loading, reload } = useLoad('/auth/me');
  const available = useProviders();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problemText(problem));

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    }
    setBusy(false);
  };

  if (!data) return <ListState loading={loading} onRetry={reload} />;
  const { user } = data;
  const shown = Object.keys(PROVIDER_NAMES).filter((p) => available.includes(p) || user.identities.some((i) => i.provider === p));
  return (
    <div className="bz-card bz-stack" style={{ gap: 14 }}>
      <h2 className="bz-card-title">Ways to sign in</h2>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <div className="bz-linked"><strong>Email</strong> <span className="bz-text-secondary">{user.email && user.has_password ? user.email : 'Not set up'}</span></div>
      {shown.map((p) => {
        const identity = user.identities.find((i) => i.provider === p);
        return (
          <div key={p} className="bz-linked bz-row--between">
            <span className="bz-row" style={{ gap: 10, minWidth: 0, flex: 1 }}><ProviderMark provider={p} /><strong>{PROVIDER_NAMES[p]}</strong> <span className="bz-text-secondary bz-truncate" style={{ minWidth: 0 }}>{identity ? identity.label : 'Not connected'}</span></span>
            {identity
              ? <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => run(async () => { await api.delete(`/auth/${p}`); await reload(); })}>Disconnect</button>
              : <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" disabled={busy} onClick={() => run(() => goToProvider(p, true))}>Connect</button>}
          </div>
        );
      })}
      <p className="bz-text-sm bz-text-secondary">This is only for signing in. To answer customers in Telegram, connect your bot or account under Integrations.</p>
    </div>
  );
}
