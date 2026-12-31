import { useEffect, useState } from 'react';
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

const LINK_MS = 14 * 60 * 1000; // the server's links work for 15 minutes

/** Gets a one-time link from `path` and opens it in Telegram. */
export function TelegramLink({ path, body, label, next, busy, run }) {
  const [link, setLink] = useState('');
  useEffect(() => {
    if (!link) return undefined;
    const timer = setTimeout(() => setLink(''), LINK_MS); // then the button for a new one is back
    return () => clearTimeout(timer);
  }, [link]);
  if (!link) {
    return <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(async () => setLink((await api.post(path, body)).data.data.url))}>{label}</button>;
  }
  return (
    <div className="bz-row" style={{ gap: 10, flexWrap: 'wrap' }}>
      <a className="bz-btn bz-btn--primary bz-btn--sm" href={link} target="_blank" rel="noopener noreferrer">Open Telegram</a>
      <span className="bz-text-sm bz-text-secondary">{next} The link works for 15 minutes, only share it with yourself.</span>
    </div>
  );
}

export function Alerts({ on, bot, onChange }) {
  const { busy, error, run } = useAction(onChange);
  return (
    <div className="bz-stack" style={{ gap: 12 }}>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <p className="bz-text-secondary">
        {on
          ? `${bot[0].toUpperCase()}${bot.slice(1)} writes to you when a customer needs you or a draft waits. You can send drafts right there with one tap.`
          : `Let ${bot} write to you when a customer needs you or a draft waits, so you do not have to keep this page open.`}
      </p>
      {on ? (
        <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => run(() => api.delete('/integrations/telegram/alerts'))}>Turn off</button>
      ) : <TelegramLink path="/integrations/telegram/alerts" label="Turn on alerts" next="Then press Start." busy={busy} run={run} />}
    </div>
  );
}

function Account({ account, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const [agreed, setAgreed] = useState(false);
  const allow = (approved) => run(() => api.put(`/integrations/telegram/accounts/${account.id}`, { approved, consent: agreed }));
  const remove = () => {
    if (window.confirm('Remove this Telegram account? Its chats stay here.')) run(() => api.delete(`/integrations/telegram/accounts/${account.id}`));
  };
  const state = !account.approved ? 'waits for your permission'
    : !account.added ? 'is almost ready. Do step 2 below. If the bot is already added there, this changes with the next message.'
    : !account.enabled ? 'was disconnected in Telegram'
      : !account.can_reply ? 'may be read, but not answered. Allow replies in Telegram under Settings, Chat Automation.'
        : 'is connected';

  return (
    <div className="bz-stack bz-linked" style={{ gap: 10 }}>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <div className="bz-row--between">
        <span><strong>{account.name}</strong>{account.username && ` @${account.username}`} <span className="bz-text-secondary">{state}</span></span>
        {account.approved && account.added
          ? <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => allow(false)}>Stop</button>
          : <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={remove}>Remove</button>}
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

function Channel({ channel, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const address = `/integrations/telegram/channels/${channel.id}`;
  const remove = () => {
    if (window.confirm(`Stop reading "${channel.title}"? Your products stay as they are.`)) run(() => api.delete(address));
  };
  return (
    <div className="bz-stack bz-linked" style={{ gap: 10 }}>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <div className="bz-row--between">
        <span><strong>{channel.title}</strong>{channel.username && ` @${channel.username}`} <span className="bz-text-secondary">{channel.approved ? 'updates your products' : 'waits for your permission'}</span></span>
        <span className="bz-row" style={{ gap: 8 }}>
          {!channel.approved && <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" disabled={busy} onClick={() => run(() => api.put(address))}>Allow</button>}
          <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={remove}>Remove</button>
        </span>
      </div>
      {!channel.approved && <p className="bz-text-sm bz-text-secondary">Added by {channel.added_by || 'someone we do not know'}. Allow this only if you know them and it is your channel: its posts will change your prices.</p>}
    </div>
  );
}

/** `bot` is the one to add to a channel, or null when the shop has to connect Telegram first. */
export function Channels({ channels, bot, onChange }) {
  return (
    <div className="bz-stack" style={{ gap: 14 }}>
      {channels.map((c) => <Channel key={c.id} channel={c} onChange={onChange} />)}
      <p className="bz-text-secondary">
        When you post a product with a price, it is saved under Products, with its photo. When you edit the post or write &quot;sold out&quot;, that changes too. If a price is not clear, nothing is guessed.
      </p>
      {bot ? (
        <>
          <a className="bz-btn bz-btn--primary bz-btn--sm" style={{ alignSelf: 'flex-start' }} href={`https://t.me/${bot}?startchannel&admin=manage_chat`} target="_blank" rel="noopener noreferrer">{channels.length ? 'Add another channel' : 'Add to my channel'}</a>
          <p className="bz-text-sm bz-text-secondary">Telegram asks you to choose the channel and make @{bot} an administrator. It only reads there and never posts.</p>
        </>
      ) : <p className="bz-text-sm bz-text-secondary">Connect your Telegram account or your shop&apos;s bot first.</p>}
    </div>
  );
}

export function OwnAccounts({ telegram, draftsOnly, onChange }) {
  const { accounts, shared_bot: shared, bot_username: bot } = telegram;
  const { busy, error, run } = useAction(onChange);
  const ready = accounts.some((a) => a.added);
  return (
    <div className="bz-stack" style={{ gap: 14 }}>
      {accounts.map((a) => <Account key={a.id} account={a} onChange={onChange} />)}
      {shared && accounts.some((a) => a.approved) && (
        <p className="bz-text-sm bz-text-secondary">To share a product in any chat, type <strong>@{shared}</strong> and its name there.</p>
      )}
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <details key={String(ready)} open={!ready}>
        <summary className="bz-link">{ready ? 'Add another account' : 'How to connect it'}</summary>
        {shared ? (
          <ol className="bz-steps">
            <li>
              <div className="bz-stack" style={{ gap: 10 }}>
                <span>Open our bot in Telegram, press <strong>Start</strong> and then <strong>Connect</strong>.</span>
                <TelegramLink path="/integrations/telegram/link" label="Connect my Telegram" next="Then press Start and Connect." busy={busy} run={run} />
              </div>
            </li>
            <li>
              <div className="bz-stack" style={{ gap: 10 }}>
                <span>In your own Telegram, open <strong>Settings</strong>, then <strong>Chat Automation</strong>, and add this bot. Older versions call it Telegram Business, Chatbots.</span>
                <div className="bz-copyline"><code>@{shared}</code><CopyButton text={`@${shared}`} /></div>
              </div>
            </li>
            <li>Leave out family, friends and other private chats there, and allow the bot to reply.</li>
          </ol>
        ) : (
        <ol className="bz-steps">
          <li>In Telegram, open <strong>@BotFather</strong>, choose @{bot} and turn on <strong>Secretary Mode</strong> in its settings.</li>
          <li>In your own Telegram, open <strong>Settings</strong>, then <strong>Chat Automation</strong>, and add <strong>@{bot}</strong>. Older versions call it Telegram Business, Chatbots.</li>
          <li>Leave out your contacts, family and friends there, and allow the bot to reply.</li>
          <li>Come back to this page. Your account appears here, and you allow it.</li>
        </ol>
        )}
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
