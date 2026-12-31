import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CopyButton } from '@/components/ui/parts';
import api from '@/lib/api';

/** Runs a change, then loads the page's data again. */
export function useAction(onChange) {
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

export const Problem = ({ children }) => children && <div className="bz-error-box" role="alert">{children}</div>;

const LINK_MS = 14 * 60 * 1000; // the server's links work for 15 minutes

/** A button that opens Telegram with a one-time link from `path`. The link is ready before the press, so one press is enough. */
export function TelegramLink({ path, newBot = false, label, next }) {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [opened, setOpened] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let gone = false;
    let timer;
    let madeAt = Infinity;
    const renew = () => { setLink(''); setRound((r) => r + 1); };
    // Phones stop timers while they are locked
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - madeAt > LINK_MS) renew(); };
    document.addEventListener('visibilitychange', onVisible);
    api.post(path, newBot ? { for: 'newbot' } : {}).then(({ data }) => {
      if (gone) return;
      setError('');
      setLink(data.data.url);
      madeAt = Date.now();
      timer = setTimeout(renew, LINK_MS);
    }).catch((err) => {
      if (gone) return;
      setLink('');
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    });
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [path, newBot, round]);

  if (error) {
    return (
      <>
        <Problem>{error}</Problem>
        <button type="button" className="bz-btn bz-btn--secondary bz-btn--full" onClick={() => { setError(''); setRound((r) => r + 1); }}>Try again</button>
      </>
    );
  }
  return (
    <>
      {link
        ? <a className="bz-btn bz-btn--primary bz-btn--lg bz-btn--full" href={link} target="_blank" rel="noopener noreferrer" onClick={() => setOpened(true)}>{label}</a>
        : <button type="button" className="bz-btn bz-btn--primary bz-btn--lg bz-btn--full" disabled>{label}</button>}
      <p className="bz-connect-hint" role="status">{opened ? 'Finish in Telegram, then come back. This page updates by itself.' : next}</p>
    </>
  );
}

/** What to do in Telegram's own settings. */
function AddBot({ bot }) {
  return (
    <>
      <ol className="bz-steps">
        <li>In Telegram, open <strong>Settings</strong>, then <strong>Edit</strong>, then <strong>Chat Automation</strong>.</li>
        <li>
          Add this bot:
          <div className="bz-copyline" style={{ marginTop: 8 }}><code>@{bot}</code><CopyButton text={`@${bot}`} /></div>
        </li>
        <li>Leave out family and friends, and allow the bot to reply.</li>
      </ol>
      <p className="bz-connect-hint">Cannot find Chat Automation? Update Telegram first.</p>
    </>
  );
}

/**
 * What an account still needs before the AI can answer there, or null. People
 * allow the shared bot in Telegram, so without that they were stopped here.
 */
export const accountNeeds = (a) => (!a.approved ? (a.shared ? 'start' : 'allow') : !a.added ? 'add' : !a.enabled ? 'add again' : !a.can_reply ? 'reply' : null);

const ACCOUNT_STATE = {
  start: 'Stopped',
  allow: 'Waiting for your OK',
  add: 'One step left',
  'add again': 'Removed in Telegram',
  reply: 'Cannot reply yet',
};

function Account({ account, bot, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const [agreed, setAgreed] = useState(false);
  const needs = accountNeeds(account);
  const allow = (approved) => run(() => api.put(`/integrations/telegram/accounts/${account.id}`, { approved, consent: agreed }));
  const remove = () => {
    if (window.confirm('Remove this Telegram account? Its chats stay here.')) run(() => api.delete(`/integrations/telegram/accounts/${account.id}`));
  };

  return (
    <div className="bz-linked bz-stack">
      <Problem>{error}</Problem>
      <div className="bz-row--between">
        <div className="bz-connect-text">
          <strong>{account.name}</strong>
          <span className={`bz-connect-state bz-connect-state--${needs === 'start' ? 'off' : needs ? 'wait' : 'on'}`}>{ACCOUNT_STATE[needs] || 'Connected'}</span>
        </div>
        {account.approved && account.added
          ? <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={() => allow(false)}>Stop</button>
          : <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={remove}>Remove</button>}
      </div>
      {(needs === 'allow' || needs === 'start') && (
        <>
          <p className="bz-text-secondary">{needs === 'start' ? 'The AI does not read or answer these chats. If your alerts came here, they are off too: turn them on again under Alerts on your phone.' : <>Allow this only if you know this person{account.username && <> (@{account.username})</>}. Anyone can add a bot to their account.</>}</p>
          <label className="bz-checkbox-row" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
            <span className="bz-text-sm">Sellumi.ai may save the chats this account shares and send them to Google&apos;s Gemini AI to write answers. I left out private chats, such as with family, in Telegram.</span>
          </label>
          <button type="button" className="bz-btn bz-btn--primary bz-btn--full" disabled={busy || !agreed} onClick={() => allow(true)}>{needs === 'start' ? 'Start again' : 'Allow'}</button>
        </>
      )}
      {(needs === 'add' || needs === 'add again') && <AddBot bot={bot} />}
      {needs === 'add' && <p className="bz-connect-hint">Already added it? This changes when the next customer writes.</p>}
      {needs === 'reply' && <p className="bz-text-secondary">In Telegram, open <strong>Settings</strong>, <strong>Edit</strong>, <strong>Chat Automation</strong>, and allow the bot to reply.</p>}
    </div>
  );
}

export function OwnAccounts({ telegram, draftsOnly, onChange }) {
  const { accounts, shared_bot: shared, bot_username: ownBot } = telegram;
  const [adding, setAdding] = useState(false);
  // The steps for one more account go away when it has arrived
  const count = useRef(accounts.length);
  useEffect(() => {
    if (accounts.length > count.current) setAdding(false);
    count.current = accounts.length;
  }, [accounts.length]);
  const connected = accounts.some((a) => !accountNeeds(a));

  if (telegram.shared_bot_down) return <p className="bz-text-secondary">Telegram cannot be reached right now. This page tries again by itself.</p>;
  return (
    <div className="bz-modal-body">
      {accounts.map((a) => <Account key={a.id} account={a} bot={a.shared ? shared : ownBot} onChange={onChange} />)}
      <p className="bz-text-secondary">
        {accounts.length === 0 && 'Customers write to you as always, and you choose which chats the AI reads. '}
        {draftsOnly ? 'The AI writes a draft. Nothing is sent until you say so. ' : 'The AI answers by itself, in your name. '}
        <Link className="bz-link" href="/settings">Change this</Link>
      </p>
      {accounts.length === 0 || adding ? (
        shared ? (
          <TelegramLink path="/integrations/telegram/link" label="Connect in Telegram" next="In Telegram, press Start, then Connect." />
        ) : (
          <>
            <p className="bz-text-secondary">First, in <strong>@BotFather</strong>, open the settings of @{ownBot} and turn on <strong>Secretary Mode</strong>. Then:</p>
            <AddBot bot={ownBot} />
            <p className="bz-text-secondary">Your account then appears here, and you allow it.</p>
          </>
        )
      ) : (
        <>
          {connected && shared && <p className="bz-text-secondary">Tip: type <strong>@{shared}</strong> and a product&apos;s name in any chat to share it.</p>}
          <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => setAdding(true)}>Add another account</button>
        </>
      )}
    </div>
  );
}

function Channel({ channel, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const address = `/integrations/telegram/channels/${channel.id}`;
  const remove = () => {
    if (window.confirm(`Stop reading "${channel.title}"? Your products stay as they are.`)) run(() => api.delete(address));
  };
  return (
    <div className="bz-linked bz-stack">
      <Problem>{error}</Problem>
      <div className="bz-row--between">
        <div className="bz-connect-text">
          <strong>{channel.title}</strong>
          <span className={`bz-connect-state bz-connect-state--${channel.approved ? 'on' : 'wait'}`}>{channel.approved ? 'Connected' : 'Waiting for your OK'}</span>
          {channel.username && <span className="bz-text-sm bz-text-secondary">@{channel.username}</span>}
        </div>
        <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={remove}>Remove</button>
      </div>
      {!channel.approved && (
        <>
          <p className="bz-text-secondary">Added by {channel.added_by || 'someone we do not know'}. Allow it only if it is your channel: its posts will change your prices.</p>
          <button type="button" className="bz-btn bz-btn--primary bz-btn--full" disabled={busy} onClick={() => run(() => api.put(address))}>Allow</button>
        </>
      )}
    </div>
  );
}

/** `bot` is the one to add to a channel, or null when the shop has to connect Telegram first. */
export function Channels({ channels, bot, onChange }) {
  return (
    <div className="bz-modal-body">
      {channels.map((c) => <Channel key={c.id} channel={c} onChange={onChange} />)}
      <p className="bz-text-secondary">Post a product with its price and photo, and it is saved under Products. Edit the post or write &quot;sold out&quot;, and the product changes too.</p>
      {bot && (
        <>
          <a className={`bz-btn bz-btn--${channels.length ? 'secondary' : 'primary bz-btn--lg'} bz-btn--full`} href={`https://t.me/${bot}?startchannel&admin=manage_chat`} target="_blank" rel="noopener noreferrer">{channels.length ? 'Add another channel' : 'Choose my channel'}</a>
          <p className="bz-connect-hint">Telegram asks you to make @{bot} an administrator. It only reads there and never posts.</p>
        </>
      )}
    </div>
  );
}

export function Alerts({ on, bot, onChange }) {
  const { busy, error, run } = useAction(onChange);
  return (
    <div className="bz-modal-body">
      <Problem>{error}</Problem>
      <p className="bz-text-secondary">
        {on ? `${bot} writes to you when a customer needs you or a draft is ready.` : 'Get a Telegram message when a customer needs you or a draft is ready. You can send the draft right there.'}
      </p>
      {on
        ? <button type="button" className="bz-btn bz-btn--secondary bz-btn--full" disabled={busy} onClick={() => run(() => api.delete('/integrations/telegram/alerts'))}>Turn off alerts</button>
        : <TelegramLink path="/integrations/telegram/alerts" label="Turn on in Telegram" next="In Telegram, press Start." />}
    </div>
  );
}
