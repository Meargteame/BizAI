import { useState } from 'react';
import { Field, ListState } from '@/components/ui/parts';
import { PROVIDER_NAMES, ProviderMark, goToProvider, problemText, useProviders } from '@/components/SignInWith';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import useLoad from '@/lib/useLoad';

/** Closed until asked for, so that nobody gets here by accident. */
function DeleteAccount({ hasPassword, shopName, isHelper }) {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => { setOpen(false); setTyped(''); setError(''); };
  const submit = async (e) => {
    e.preventDefault();
    if (!window.confirm('Delete your account for good? This cannot be undone.')) return;
    setBusy(true);
    setError('');
    try {
      await api.delete('/auth/account', { data: hasPassword ? { password: typed } : { confirm: typed.trim() } });
      logout();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
      setBusy(false);
    }
  };

  return (
    <div className="bz-card bz-stack" style={{ gap: 14 }}>
      <h2 className="bz-card-title">Delete account</h2>
      <p className="bz-text-sm bz-text-secondary">
        This deletes your account{isHelper ? <>. The shop <strong>{shopName}</strong> and its chats stay</> : shopName && <> and your shop <strong>{shopName}</strong> with all its products, customers, chats, leads, orders and appointments. The shop page and the AI stop working</>}. This cannot be undone.
      </p>
      {!open && <div><button type="button" className="bz-btn bz-btn--secondary bz-btn--delete bz-btn--sm" onClick={() => setOpen(true)}>Delete account</button></div>}
      {open && (
        <form className="bz-stack" style={{ gap: 14 }} onSubmit={submit}>
          <Field label={hasPassword ? 'Your password' : 'Type DELETE to confirm'}>
            {hasPassword
              ? <input className="bz-input" type="password" autoComplete="current-password" required value={typed} onChange={(e) => setTyped(e.target.value)} />
              : <input className="bz-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} required value={typed} onChange={(e) => setTyped(e.target.value)} />}
          </Field>
          {error && <div className="bz-error-box" role="alert">{error}</div>}
          <div className="bz-row" style={{ gap: 10 }}>
            <button type="submit" className="bz-btn bz-btn--secondary bz-btn--delete bz-btn--sm" disabled={busy}>{busy ? 'Deleting…' : isHelper ? 'Delete my account' : 'Delete everything'}</button>
            <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={close}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

/** How the owner signs in, and how to delete the account. */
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
    <div className="bz-stack">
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
        <p className="bz-text-sm bz-text-secondary">This is only for signing in.{user.role !== 'helper' && ' To answer customers in Telegram, connect your bot or account under Integrations.'}</p>
      </div>
      <DeleteAccount hasPassword={user.has_password} shopName={data.business?.name} isHelper={user.role === 'helper'} />
    </div>
  );
}
