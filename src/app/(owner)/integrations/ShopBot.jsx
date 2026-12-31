import { useState } from 'react';
import { CopyButton } from '@/components/ui/parts';
import api from '@/lib/api';
import { Problem, TelegramLink, useAction } from './OwnTelegram';

function TokenForm({ onChange }) {
  const { busy, error, run } = useAction(onChange);
  const [token, setToken] = useState('');
  const connect = (e) => {
    e.preventDefault();
    run(() => api.post('/integrations/telegram/connection', { token }));
  };
  return (
    <form className="bz-stack" onSubmit={connect}>
      <Problem>{error}</Problem>
      <p className="bz-text-secondary">In <strong>@BotFather</strong>, choose your bot and open <strong>API Token</strong>. Copy the token and paste it here. Treat it like a password.</p>
      <input className="bz-input" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="Bot token" aria-label="Bot token" />
      <button type="submit" className="bz-btn bz-btn--secondary bz-btn--full" disabled={busy || !token.trim()}>{busy ? 'Connecting…' : 'Connect bot'}</button>
    </form>
  );
}

const NOT_READY = <p className="bz-text-secondary">Not available yet. The server administrator needs to set CHANNEL_WEBHOOK_SECRET and PUBLIC_URL first.</p>;

/** The shop's own bot. Telegram makes it, or the owner pastes the token of one they have. */
export default function ShopBot({ telegram, privacyUrl, onChange }) {
  const { busy, error, run } = useAction(onChange);
  const { bot_username: bot, needs_reconnect: broken, can_connect: canConnect, can_make_bot: canMake } = telegram;
  const disconnect = () => {
    if (window.confirm('Disconnect this bot? It will stop answering customers.')) run(() => api.delete('/integrations/telegram/connection'));
  };

  if (bot) {
    const link = `https://t.me/${bot}`;
    return (
      <div className="bz-modal-body">
        <Problem>{error}</Problem>
        {broken ? (
          <>
            <p className="bz-text-secondary">@{bot} has stopped and has to be connected again.</p>
            {canConnect ? <TokenForm onChange={onChange} /> : NOT_READY}
          </>
        ) : (
          <>
            <p className="bz-text-secondary">Share this link with your customers. The AI answers them, and you see their chats under Conversations.</p>
            <div className="bz-copyline"><code>{link}</code><CopyButton text={link} /></div>
            <a className="bz-btn bz-btn--secondary bz-btn--full" href={link} target="_blank" rel="noopener noreferrer">Open my bot</a>
            <details className="bz-more">
              <summary>Add a privacy policy</summary>
              <div className="bz-stack">
                <p className="bz-text-secondary">Telegram wants every bot to have one. In @BotFather, open your bot&apos;s settings and set its privacy policy to this address:</p>
                <div className="bz-copyline"><code>{privacyUrl}</code><CopyButton text={privacyUrl} /></div>
              </div>
            </details>
          </>
        )}
        <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={disconnect}>Disconnect</button>
      </div>
    );
  }
  if (!canConnect) return NOT_READY;
  if (!canMake) {
    return (
      <div className="bz-modal-body">
        <p className="bz-text-secondary">In Telegram, open <strong>@BotFather</strong>, send <strong>/newbot</strong> and follow the steps.</p>
        <TokenForm onChange={onChange} />
      </div>
    );
  }
  return (
    <div className="bz-modal-body">
      <p className="bz-text-secondary">A bot with your shop&apos;s name and picture. Customers write to it, and the AI answers. It belongs to you.</p>
      <TelegramLink path="/integrations/telegram/link" newBot label="Create my bot" next="In Telegram, press Start, then Continue." />
      <details className="bz-more">
        <summary>I already have a bot</summary>
        <TokenForm onChange={onChange} />
      </details>
    </div>
  );
}
