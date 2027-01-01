'use client';

import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import { BellIcon, BotIcon, CampaignsIcon, GlobeIcon, MessagesIcon, PhoneIcon, SendIcon } from '@/components/icons/Icons';
import { CopyButton, ListState, Modal } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import useLoad from '@/lib/useLoad';
import usePolling from '@/lib/usePolling';
import { Alerts, Channels, OwnAccounts, accountNeeds } from './OwnTelegram';
import ShopBot from './ShopBot';

function WhatsApp({ whatsapp }) {
  if (whatsapp.linked) {
    return (
      <p className="bz-text-secondary">
        {whatsapp.number ? <>Customers can write to <a className="bz-link" href={`https://wa.me/${whatsapp.number.slice(1)}`} target="_blank" rel="noopener noreferrer">{whatsapp.number}</a>.</> : 'Customers can write to your WhatsApp number.'} Their chats appear under Conversations.
        {whatsapp.can_reply ? ' WhatsApp allows replies only within 24 hours of the customer\'s last message.' : ' Sellumi.ai cannot reply there yet. The server administrator needs to set WHATSAPP_ACCESS_TOKEN.'}
      </p>
    );
  }
  return (
    <p className="bz-text-secondary">
      You need a phone number that is not used in a WhatsApp app. We register it for you.
      {whatsapp.contact ? <> To start, write to <a className="bz-link" href={`mailto:${whatsapp.contact}`}>{whatsapp.contact}</a>.</> : ' To start, ask the person who runs Sellumi.ai for you.'}
    </p>
  );
}

function Website({ code }) {
  return (
    <div className="bz-modal-body">
      <p className="bz-text-secondary">Send this code to the person who made your website. They paste it just before &lt;/body&gt;, and a chat button appears.</p>
      <div className="bz-copyline"><code>{code}</code><CopyButton text={code} /></div>
    </div>
  );
}

/**
 * One way to reach the shop: what it does, how it is going, and one button.
 * `state` is ["on" | "wait" | "off", text], shown instead of the description.
 */
function Item({ id, icon: Icon, title, text, state, children }) {
  return (
    <li className="bz-connect-item" id={id}>
      <span className="bz-connect-icon" aria-hidden="true"><Icon size={19} /></span>
      <div className="bz-connect-text">
        <h3>{title}</h3>
        {state ? <span className={`bz-connect-state bz-connect-state--${state[0]}`}>{state[1]}</span> : <span className="bz-text-secondary">{text}</span>}
      </div>
      {children}
    </li>
  );
}

function Group({ title, children }) {
  return (
    <section>
      <h2 className="bz-connect-title">{title}</h2>
      <ul className="bz-connect-list">{children}</ul>
    </section>
  );
}

const withAt = (names) => names.map((a) => (a.username ? `@${a.username}` : a.name || a.title));
const listed = ([first, ...more]) => `Connected: ${first}${more.length ? ` and ${more.length} more` : ''}`;

function accountState(accounts) {
  const needs = accounts.map(accountNeeds);
  if (needs.includes('allow')) return ['wait', 'An account waits for your OK'];
  if (needs.some((n) => n && n !== 'start')) return ['wait', 'One step left'];
  const working = accounts.filter((a) => !accountNeeds(a));
  if (working.length) return ['on', listed(withAt(working))];
  return accounts.length ? ['off', 'Stopped'] : null;
}

function channelState(channels, bot) {
  if (channels.some((c) => !c.approved)) return ['wait', 'A channel waits for your OK'];
  if (channels.length) return ['on', listed(withAt(channels))];
  return bot ? null : ['off', 'Connect your Telegram first'];
}

export default function IntegrationsPage() {
  const { business } = useAuth();
  const { data: status, loading, reload } = useLoad('/integrations/status');
  const [open, setOpen] = useState(null);
  // Alerts and accounts are switched on in Telegram, so their state changes while this page is open.
  usePolling(async () => { if (status?.telegram.connected || status?.telegram.shared_bot || status?.telegram.shared_bot_down) await reload(); }, open ? 4000 : 8000);

  if (!status) return <Layout title="Integrations" subtitle="Where customers can reach you"><ListState loading={loading} onRetry={reload} /></Layout>;

  const { telegram, whatsapp, web_widget: widget, ai } = status;
  const { shared_bot: shared, shared_bot_down: sharedDown, connected: ownBot, accounts, channels } = telegram;
  const chatUrl = `${window.location.origin}/shop/${business.slug}`;
  const privacyUrl = `${new URL(widget.portal_url).origin}/privacy`;
  // The shared bot only knows whose channel it is when it knows the person.
  const knowsMe = accounts.some((a) => a.approved) || (telegram.alerts && telegram.alerts_bot === shared);
  const channelBot = ownBot ? telegram.bot_username : shared && knowsMe ? shared : null;
  const alertsBot = shared && !(telegram.alerts && telegram.alerts_bot !== shared) ? `@${shared}` : 'Your bot';

  const onAccount = accountState(accounts);
  const onChannel = channelState(channels, channelBot);
  const onBot = telegram.needs_reconnect ? ['wait', 'Has to be connected again'] : ownBot ? ['on', `Connected: @${telegram.bot_username}`] : null;

  const dialogs = {
    account: ['Your Telegram account', <OwnAccounts key="account" telegram={telegram} draftsOnly={business.ai_draft_channels?.includes('telegram_business')} onChange={reload} />],
    bot: ['Your shop\'s bot', <ShopBot key="bot" telegram={telegram} privacyUrl={privacyUrl} onChange={reload} />],
    channel: ['Your Telegram channel', <Channels key="channel" channels={channels} bot={channelBot} onChange={reload} />],
    alerts: ['Alerts on your phone', <Alerts key="alerts" on={telegram.alerts} bot={alertsBot} onChange={reload} />],
    website: ['Chat button on your website', <Website key="website" code={widget.embed_code} />],
    whatsapp: ['WhatsApp', <WhatsApp key="whatsapp" whatsapp={whatsapp} />],
  };
  /** Blue is for what needs the seller now: something that waits, or else the very first step. */
  const button = (id, state, first = false) => {
    const label = !state ? 'Set up' : state[0] === 'wait' ? 'Continue' : 'Manage';
    return <button type="button" className={`bz-btn bz-btn--${state?.[0] === 'wait' || first ? 'primary' : 'secondary'} bz-btn--sm`} aria-label={`${label}: ${dialogs[id][0]}`} onClick={() => setOpen(id)}>{label}</button>;
  };
  const showAccount = shared || sharedDown || ownBot || accounts.length > 0;
  const nothingYet = !accounts.length && !telegram.bot_username;

  return (
    <Layout title="Integrations" subtitle="Where customers can reach you">
      <div className="bz-connect">
        {!ai.enabled && (
          <div className="bz-alert bz-alert--warning">AI replies are off, so customers can only leave their contact details. To turn them on, set LLM_API_KEY on the server.</div>
        )}

        <Group title="Telegram">
          {showAccount && (
            <Item id="account" icon={SendIcon} title="Your Telegram account" text="The AI helps you answer people who write to you" state={sharedDown ? ['off', 'Telegram cannot be reached. Trying again…'] : onAccount}>
              {!sharedDown && button('account', onAccount, nothingYet)}
            </Item>
          )}
          <Item id="bot" icon={BotIcon} title="Your shop's bot" text="Customers write to it, and the AI answers" state={onBot}>
            {button('bot', onBot, nothingYet && !showAccount)}
          </Item>
          {(shared || ownBot || channels.length > 0) && (
            <Item id="channel" icon={CampaignsIcon} title="Your channel" text="Your posts update your products and prices" state={onChannel}>
              {(channelBot || channels.length > 0) && button('channel', onChannel)}
            </Item>
          )}
          {(shared || ownBot) && (
            <Item id="alerts" icon={BellIcon} title="Alerts on your phone" text="A message when a customer needs you" state={telegram.alerts ? ['on', 'On'] : null}>
              {button('alerts', telegram.alerts ? ['on'] : null)}
            </Item>
          )}
        </Group>

        <Group title="Other places">
          <Item id="chat" icon={MessagesIcon} title="Shop page" text={<>Your products and the chat, at one link. <a className="bz-link" href={chatUrl} target="_blank" rel="noopener noreferrer">See it</a></>}>
            <CopyButton text={chatUrl} label="Copy link" />
          </Item>
          <Item id="website" icon={GlobeIcon} title="Your website" text="Add a chat button to it">{button('website')}</Item>
          <Item id="whatsapp" icon={PhoneIcon} title="WhatsApp" text="Optional, for customers who prefer it" state={whatsapp.linked ? (whatsapp.can_reply ? ['on', `Connected${whatsapp.number ? `: ${whatsapp.number}` : ''}`] : ['off', 'Cannot reply yet']) : null}>
            {button('whatsapp', whatsapp.linked ? ['on'] : null)}
          </Item>
        </Group>
      </div>
      {open && <Modal title={dialogs[open][0]} onClose={() => setOpen(null)}>{dialogs[open][1]}</Modal>}
    </Layout>
  );
}
