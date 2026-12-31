import { useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';

/** Runs a change, then loads the page's data again. */
function useAction(onChange) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await onChange();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    }
    setBusy(false);
  };
  return { busy, error, run };
}

export function Alerts({ on, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const [link, setLink] = useState('');
  return (
    <div className="bz-stack" style={{ gap: 12 }}>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <p className="bz-text-secondary">
        {on
          ? 'Your bot writes to you when a customer needs you or a draft waits. You can send drafts right there with one tap.'
          : 'Let your bot write to you when a customer needs you or a draft waits, so you do not have to keep this page open.'}
      </p>
      {on ? (
        <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => { setLink(''); run(() => api.delete('/integrations/telegram/alerts')); }}>Turn off</button>
      ) : link ? (
        <div className="bz-row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <a className="bz-btn bz-btn--primary bz-btn--sm" href={link} target="_blank" rel="noopener noreferrer">Open Telegram</a>
          <span className="bz-text-sm bz-text-secondary">Then press Start. The link works for 15 minutes, only share it with yourself.</span>
        </div>
      ) : (
        <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(async () => setLink((await api.post('/integrations/telegram/alerts')).data.data.url))}>Turn on alerts</button>
      )}
    </div>
  );
}

function Account({ account, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const [agreed, setAgreed] = useState(false);
  const allow = (approved) => run(() => api.put(`/integrations/telegram/accounts/${account.id}`, { approved, consent: agreed }));
  const state = !account.approved ? 'waits for your permission'
    : !account.enabled ? 'was disconnected in Telegram'
      : !account.can_reply ? 'may be read, but not answered. Allow replies in Telegram under Settings, Chat Automation.'
        : 'is connected';

  return (
    <div className="bz-stack bz-linked" style={{ gap: 10 }}>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <div className="bz-row--between">
        <span><strong>{account.name}</strong>{account.username && ` @${account.username}`} <span className="bz-text-secondary">{state}</span></span>
        {account.approved && <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => allow(false)}>Stop</button>}
      </div>
      {!account.approved && (
        <>
          <p className="bz-text-sm bz-text-secondary">Allow this only if you know this person. Anyone can add a bot to their account.</p>
          <label className="bz-checkbox-row">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
            <span className="bz-text-sm">Sellumi.ai may save the chats this account shares and send them to Google&apos;s Gemini AI to write answers. I left out private chats, such as with family, in Telegram.</span>
          </label>
          <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy || !agreed} onClick={() => allow(true)}>Allow</button>
        </>
      )}
    </div>
  );
}

export function OwnAccounts({ telegram, draftsOnly, onChange }) {
  const { accounts, bot_username: bot } = telegram;
  return (
    <div className="bz-stack" style={{ gap: 14 }}>
      {accounts.map((a) => <Account key={a.id} account={a} onChange={onChange} />)}
      <details open={accounts.length === 0}>
        <summary className="bz-link">{accounts.length ? 'Add another account' : 'How to connect it'}</summary>
        <ol className="bz-steps">
          <li>In Telegram, open <strong>@BotFather</strong>, choose @{bot} and turn on <strong>Secretary Mode</strong> in its settings.</li>
          <li>In your own Telegram, open <strong>Settings</strong>, then <strong>Chat Automation</strong>, and add <strong>@{bot}</strong>. Older versions call it Telegram Business, Chatbots.</li>
          <li>Leave out your contacts, family and friends there, and allow the bot to reply.</li>
          <li>Come back to this page. Your account appears here, and you allow it.</li>
        </ol>
      </details>
      <p className="bz-text-sm bz-text-secondary">
        {draftsOnly
          ? 'The AI only writes drafts here. Nothing is sent in your name until you say so. '
          : 'The AI answers by itself here, in your name. '}
        <Link className="bz-link" href="/settings">Change this in Settings</Link>
      </p>
    </div>
  );
}
