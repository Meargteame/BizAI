import { useState } from 'react';
import { Avatar, CopyButton, ListState } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';
import { plural } from '@/lib/format';
import useLoad from '@/lib/useLoad';
import { PlusIcon } from '@/components/icons/Icons';

/** Who helps in the shop. */
export default function TeamTab({ isHelper }) {
  const { user } = useAuth();
  const { data: people, loading, reload } = useLoad('/team');
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
  const invite = () => run(async () => setLink((await api.post('/team/invites')).data.data));
  const remove = (person) => {
    const leaves = person.id === user.id;
    if (!window.confirm(leaves ? 'Leave this shop? You can no longer see its chats and orders.' : `Remove ${person.name}? They can no longer see this shop.`)) return;
    run(async () => {
      await api.delete(`/team/members/${person.id}`);
      if (leaves) window.location.href = '/';
      else await reload();
    });
  };

  if (!people) return <ListState loading={loading} onRetry={reload} />;
  return (
    <div className="bz-settings-section">
      <div>
        <h2 className="bz-settings-section-title">Team</h2>
        <p className="bz-settings-section-desc">Helpers answer customers and manage orders and products. They cannot change your settings.</p>
      </div>
      <div className="bz-stack">
        <div className="bz-card bz-stack">
          {people.map((p) => (
            <div key={p.id} className="bz-row--between" style={{ gap: 12 }}>
              <div className="bz-person" style={{ minWidth: 0 }}><Avatar name={p.name} small /><div style={{ minWidth: 0 }}><div className="bz-truncate">{p.name}</div>{p.email && <div className="bz-text-sm bz-text-secondary bz-truncate">{p.email}</div>}</div></div>
              {p.role === 'owner' ? <span className="bz-badge bz-badge--muted">Owner</span>
                : (!isHelper || p.id === user.id) && <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" aria-label={isHelper ? 'Leave this shop' : `Remove ${p.name}`} disabled={busy} onClick={() => remove(p)}>{isHelper ? 'Leave' : 'Remove'}</button>}
            </div>
          ))}
        </div>
        {error && <div className="bz-error-box" role="alert">{error}</div>}
        {link ? (
          <div className="bz-card bz-stack" role="status">
            <p>Send this link to your helper. It works once, for {plural(link.days, 'day')}.</p>
            <div className="bz-copyline"><code>{link.url}</code><CopyButton text={link.url} /></div>
          </div>
        ) : !isHelper && (
          <button type="button" className="bz-btn bz-btn--secondary" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={invite}><PlusIcon size={14} /> Invite a helper</button>
        )}
      </div>
    </div>
  );
}
