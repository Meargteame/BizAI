'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import useQuery from '@/lib/useQuery';
import Layout from '@/components/layout/Layout';
import { Avatar, Channel, Chips, Empty, ListState, SearchBox } from '@/components/ui/parts';
import api from '@/lib/api';
import { channelLabel, customerName, fullTime, isOwnChat, needsReply, shortTime } from '@/lib/format';
import usePolling from '@/lib/usePolling';
import { setWaiting } from '@/lib/useWaiting';
import smallJpeg from '@/lib/smallJpeg';
import download, { fileName } from '@/lib/download';
import { useAuth } from '@/contexts/AuthContext';
import Attachment from './Attachment';
import { ArrowLeftIcon, DownloadIcon, ImageIcon, MessagesIcon, PhoneIcon, SendIcon, SparklesIcon, TrashIcon } from '@/components/icons/Icons';

const isPaused = (conv) => !!conv?.ai_paused_until && new Date(conv.ai_paused_until) > new Date();

const senderLabel = (role, ownChat) => ({
  user: ownChat ? 'You' : 'Customer', assistant: 'AI', owner: 'You', system: 'Automatic notice',
}[role] || 'Customer');
/** An answer by the AI to the latest message, which only the owner can send. */
const hasDraft = (conv) => !!conv.ai_draft && conv.ai_draft_for === conv.last_message?.id;
const PREVIEW_PREFIX = { assistant: 'AI: ', owner: 'You: ' };

function AiDraft({ text, image, pictures, warnings, busy, onSend, onEdit, onSkip }) {
  return (
    <div className="bz-draft">
      <div className="bz-draft-label"><SparklesIcon size={13} /> Draft by the AI. Not sent yet.</div>
      {image && <img className="bz-msg-image" src={image} alt="Picture that is sent with this answer" onError={(e) => { e.currentTarget.hidden = true; }} />}
      {pictures > 1 && <div className="bz-text-sm bz-text-secondary">All {pictures} pictures of the product are sent.</div>}
      <div className="bz-draft-text">{text}</div>
      {warnings?.length > 0 && <div className="bz-alert bz-alert--warning">Check first: {warnings.join(', ')} is not in your price list.</div>}
      <div className="bz-row" style={{ gap: 8 }}>
        <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" disabled={busy} onClick={onSend}><SendIcon size={14} /> Send draft</button>
        <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={onEdit}>Edit</button>
        <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={onSkip}>Skip</button>
      </div>
    </div>
  );
}

/** What a message says besides its picture. */
const textOf = (m) => (m.image_url && m.role === 'owner' ? m.content.replace(/^\[Photo\] ?/, '') : m.content);

const toBase64 = (blob) => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result.split(',')[1]);
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});

/** Chooses a photo, which is then sent with the text. */
function PhotoButton({ disabled, onPick, onError }) {
  const input = useRef(null);
  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // the same photo can be chosen again
    if (!file) return;
    try {
      onPick(await toBase64(await smallJpeg(file)));
    } catch (err) {
      onError(err.message);
    }
  };
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={pick} />
      <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label="Add a photo" title="Add a photo" disabled={disabled} onClick={() => input.current.click()}><ImageIcon size={18} /></button>
    </>
  );
}

/** One open chat. Mounted again for every conversation. */
function Thread({ conv, draft, setDraft, onBack, onChanged }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = useRef(null);
  const atBottom = useRef(true); // new messages must not pull the owner away from older ones
  const messages = detail?.messages || [];
  const paused = isPaused(detail);
  const own = isOwnChat(conv);
  const { user } = useAuth();
  const phone = detail?.customer?.phone;
  const [photo, setPhoto] = useState(null); // in base64, until it is sent
  const [editing, setEditing] = useState(null); // the draft that was moved to the reply box
  const showDraft = !!detail?.ai_draft && !detail.reply_problem && !(editing === detail.ai_draft_for && draft.trim());

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/conversations/${conv.id}`);
      if (data.success) setDetail(data.data);
    } catch { /* the next poll tries again */ }
    setLoading(false);
  }, [conv.id]);

  usePolling(load, 5000);

  useEffect(() => {
    if (atBottom.current && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length]);

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Please try again.');
    }
    await Promise.all([load(), onChanged()]);
    setBusy(false);
  };

  const send = () => {
    if (!(draft.trim() || photo) || busy) return;
    run(async () => {
      const { data } = await api.post(`/conversations/${conv.id}/reply`, { content: draft, ...(photo && { photo }) });
      setDraft(now => (now === draft ? '' : now)); // keep what was typed meanwhile
      setPhoto(null);
      atBottom.current = true;
      if (data.data.warning) setError(data.data.warning);
    });
  };
  const sendDraft = () => run(async () => {
    const { data } = await api.post(`/conversations/${conv.id}/draft`, { message_id: detail.ai_draft_for });
    atBottom.current = true;
    if (data.data.warning) setError(data.data.warning);
  });
  const skipDraft = () => run(() => api.delete(`/conversations/${conv.id}/draft`));
  const editDraft = () => {
    setEditing(detail.ai_draft_for);
    setDraft(() => detail.ai_draft);
  };
  const remove = async () => {
    if (!window.confirm(own
      ? 'Delete this chat? This cannot be undone.'
      : `Delete everything about ${customerName(conv)}? This deletes all their chats, contact details, leads, appointments and open orders. Finished sales stay in your numbers, without the person. It cannot be undone.`)) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/conversations/${conv.id}`);
      await onChanged();
      onBack();
    } catch (err) {
      setError(err.response?.data?.error || 'The chat was not deleted. Please try again.');
      setBusy(false);
    }
  };
  const setPaused = (value) => run(() => api.put(`/conversations/${conv.id}/ai`, { paused: value }));
  const save = async () => {
    setError('');
    try {
      await download(`/conversations/${conv.id}/export`, `${fileName(customerName(conv), 'customer')}.txt`);
    } catch {
      setError('The copy could not be made. Please try again.');
    }
  };

  return (
    <section className="bz-thread" aria-label={`Chat with ${customerName(conv)}`}>
      <div className="bz-thread-head">
        <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm bz-thread-back" aria-label="Back to all chats" onClick={onBack}><ArrowLeftIcon size={20} /></button>
        <Avatar name={customerName(conv)} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="bz-thread-title bz-truncate">{own ? conv.title : customerName(conv)}</div>
          <div className="bz-text-xs bz-text-muted">{channelLabel(conv.channel)} · Started {fullTime(conv.created_at)}</div>
        </div>
        {phone && <a className="bz-btn bz-btn--secondary bz-btn--sm" href={`tel:${phone.replace(/\s/g, '')}`} aria-label={`Call ${phone}`}><PhoneIcon size={14} /> <span className="bz-hide-phone">{phone}</span></a>}
        {!own && user?.role !== 'helper' && <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label="Download this customer's data" title="Download this customer's data" onClick={save}><DownloadIcon size={16} /></button>}
        <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label={own ? 'Delete chat' : 'Delete chat and customer'} title={own ? 'Delete chat' : 'Delete chat and customer'} disabled={busy} onClick={remove}><TrashIcon size={16} /></button>
      </div>

      <div
        className="bz-thread-messages" ref={list}
        onScroll={e => {
          const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
          atBottom.current = scrollHeight - scrollTop - clientHeight < 60;
        }}
      >
        {!detail ? <ListState loading={loading} onRetry={load} />
          : messages.length === 0 ? <Empty title="No messages" />
            : messages.map((m) => (
              <div key={m.id} className={`bz-msg bz-msg--${m.role}${(m.role === 'user') === own ? ' bz-msg--ours' : ''}`}>
                {m.image_url && <img className="bz-msg-image" src={m.image_url} alt={m.role === 'owner' ? 'Photo from the shop' : 'Picture sent with this answer'} loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} />}
                {m.attachment && <Attachment conversationId={conv.id} messageId={m.id} attachment={m.attachment} />}
                {m.about && <div className="bz-msg-about">{m.about}</div>}
                {textOf(m) && <div className="bz-msg-text">{textOf(m)}</div>}
                <div className="bz-msg-meta">{senderLabel(m.role, own)} · {fullTime(m.created_at)}{m.delivery === 'unconfirmed' && ' · not confirmed'}{m.delivery === 'failed' && ' · not delivered'}</div>
              </div>
            ))}
      </div>

      {error && <div className="bz-error-box" role="alert">{error}</div>}
      {detail?.is_public && (
        <div className="bz-thread-foot">
          {detail.handoff_at && (
            <div className="bz-alert bz-alert--warning" style={{ justifyContent: 'space-between' }}>
              <span>This customer needs you: {detail.handoff_reason}</span>
              <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => run(() => api.put(`/conversations/${conv.id}`, { handled: true }))}>Done</button>
            </div>
          )}
          {!detail.ai_enabled ? (
            <span className="bz-text-sm bz-text-secondary">
              {detail.drafts_only ? 'The AI is off, so it writes no drafts. This customer waits for your answer.' : 'AI replies are off. Customers only get an automatic notice until you answer.'}
            </span>
          ) : detail.drafts_only && !paused ? !showDraft && (
            <span className="bz-text-sm bz-text-secondary">The AI only writes drafts here. Nothing is sent without you.</span>
          ) : !detail.reply_problem && (
            <div className="bz-row--between">
              <span className="bz-text-sm bz-text-secondary">
                {paused
                  ? `The AI is paused here until ${fullTime(detail.ai_paused_until)}.`
                  : 'The AI answers here. It pauses when you reply.'}
              </span>
              <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" disabled={busy} onClick={() => setPaused(!paused)}>
                {paused ? 'Let AI answer' : 'Pause AI'}
              </button>
            </div>
          )}
          {showDraft && <AiDraft text={detail.ai_draft} image={detail.ai_draft_image} pictures={detail.ai_draft_pictures} warnings={detail.ai_draft_warnings} busy={busy} onSend={sendDraft} onEdit={editDraft} onSkip={skipDraft} />}
          {detail.reply_problem ? (
            <div className="bz-alert bz-alert--info">{detail.reply_problem}</div>
          ) : (
            <>
              {photo && (
                <div className="bz-reply-photo">
                  <img src={`data:image/jpeg;base64,${photo}`} alt="Photo to send" />
                  <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" disabled={busy} onClick={() => setPhoto(null)}>Remove</button>
                </div>
              )}
              <textarea
                className="bz-textarea"
                rows={2}
                maxLength={photo ? 1000 : 4000}
                value={draft}
                onChange={e => setDraft(() => e.target.value)}
                placeholder="Write to the customer…"
                aria-label="Reply"
              />
              <div className="bz-row--between">
                <PhotoButton disabled={busy} onPick={(p) => { setPhoto(p); setError(''); }} onError={setError} />
                <span className="bz-text-xs bz-text-muted" style={{ flex: 1 }}>
                  {detail.channel === 'web_widget' && 'They see this only while your chat page is open in their browser.'}
                </span>
                <button type="button" className="bz-btn bz-btn--primary" disabled={busy || !(draft.trim() || photo)} onClick={send}>
                  <SendIcon size={14} /> Send reply
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

function InboxItem({ conv, active, onOpen }) {
  const waiting = needsReply(conv);
  const last = conv.last_message;
  return (
    <button type="button" className={`bz-inbox-item${active ? ' active' : ''}${waiting ? ' waiting' : ''}`} aria-current={active || undefined} onClick={onOpen}>
      <Avatar name={customerName(conv)} />
      <div style={{ minWidth: 0 }}>
        <div className="bz-inbox-line">
          <span className="bz-inbox-name bz-truncate">{customerName(conv)}</span>
          <span className="bz-inbox-time">{shortTime(conv.updated_at)}</span>
        </div>
        <div className="bz-inbox-preview bz-truncate">{last ? `${isOwnChat(conv) ? '' : PREVIEW_PREFIX[last.role] || ''}${last.content}` : conv.title}</div>
        <div className="bz-inbox-line">
          <Channel channel={conv.channel} />
          {hasDraft(conv) ? <span className="bz-badge bz-badge--accent">Draft ready</span>
            : waiting && <span className="bz-badge bz-badge--warning">{conv.handoff_at ? 'Needs you' : 'Needs reply'}</span>}
        </div>
      </div>
    </button>
  );
}

export default function ConversationsPage() {
  const [conversations, setConversations] = useState(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [params, change] = useQuery();
  const [drafts, setDrafts] = useState({}); // unsent replies, kept while the owner looks at other chats
  const show = params.get('show') || 'all';
  const chatId = params.get('chat');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/conversations');
      setConversations(data.data);
      setWaiting(data.data.filter(needsReply).length);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  usePolling(load, 8000);

  const all = conversations || [];
  const customers = all.filter((c) => !isOwnChat(c));
  const ownChats = all.filter(isOwnChat);
  const channels = [...new Set(customers.map((c) => c.channel).filter(Boolean))];
  const filters = [
    ['all', `All · ${customers.length}`],
    ['waiting', `Needs reply · ${customers.filter(needsReply).length}`],
    ...channels.map((c) => [c, channelLabel(c)]),
    ...(ownChats.length ? [['mine', 'My Co-Pilot chats']] : []),
  ];
  const word = search.trim().toLowerCase();
  const visible = (show === 'mine' ? ownChats : customers.filter((c) => show === 'all' || (show === 'waiting' ? needsReply(c) : c.channel === show)))
    .filter((c) => !word || [customerName(c), c.title, c.last_message?.content].some((t) => t?.toLowerCase().includes(word)));
  const open = all.find((c) => c.id === chatId);
  const firstId = visible[0]?.id;

  // With room for both, start with a chat open. On phones the list comes first.
  useEffect(() => {
    if (!chatId && firstId && !word && window.matchMedia('(min-width: 769px)').matches) change({ chat: firstId }, { replace: true });
  }, [chatId, firstId, word, change]);

  return (
    <Layout title="Conversations">
      <div className="bz-toolbar">
        <Chips options={filters} value={show} onChange={(id) => change({ show: id === 'all' ? null : id, chat: null }, { replace: true })} label="Show" />
        <SearchBox value={search} onChange={setSearch} placeholder="Search chats" />
      </div>

      {!conversations ? <ListState loading={!failed} onRetry={load} /> : all.length === 0 ? (
        <div className="bz-card">
          <Empty icon={MessagesIcon} title="No conversations yet">Customer chats from your chat page and Telegram appear here.</Empty>
        </div>
      ) : (
        <div className={`bz-inbox${open ? ' bz-inbox--open' : ''}`}>
          <div className="bz-inbox-list">
            {visible.map((c) => <InboxItem key={c.id} conv={c} active={c.id === chatId} onOpen={() => change({ chat: c.id })} />)}
            {visible.length === 0 && (
              <Empty title={word ? 'No chats match your search' : show === 'waiting' ? 'Nobody is waiting' : 'No chats here'}>
                {!word && show === 'waiting' && 'Every customer has an answer.'}
              </Empty>
            )}
          </div>
          {open
            ? (
              <Thread
                key={open.id} conv={open} onBack={() => change({ chat: null })} onChanged={load}
                draft={drafts[open.id] || ''} setDraft={(update) => setDrafts(d => ({ ...d, [open.id]: update(d[open.id] || '') }))}
              />
            )
            : <div className="bz-thread" style={{ justifyContent: 'center' }}><Empty icon={MessagesIcon} title="Choose a chat to read it" /></div>}
        </div>
      )}
    </Layout>
  );
}
