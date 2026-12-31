import { useCallback, useEffect, useState } from 'react';
import api from '@/lib/api';

const NAMES = { voice: 'voice message', audio: 'audio', video: 'video', video_note: 'video', document: 'file' };

/** A photo or file of the customer. It needs the sign-in, so the page loads it itself. Photos come at once, the rest on request. */
export default function Attachment({ conversationId, messageId, attachment: { kind, name } }) {
  const [file, setFile] = useState(null); // { url, type }
  const [state, setState] = useState(kind === 'photo' ? 'loading' : 'idle');
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    setState('loading');
    try {
      const { data } = await api.get(`/conversations/${conversationId}/files/${messageId}`, { responseType: 'blob' });
      setFile({ url: URL.createObjectURL(data), type: data.type });
      setState('ready');
    } catch (err) {
      const text = await err.response?.data?.text?.().catch(() => '');
      try { setProblem(JSON.parse(text).error); } catch { setProblem('Could not be loaded.'); }
      setState('failed');
    }
  }, [conversationId, messageId]);

  useEffect(() => { if (kind === 'photo') load(); }, [kind, load]);
  useEffect(() => (file ? () => URL.revokeObjectURL(file.url) : undefined), [file]);

  const what = NAMES[kind] || 'photo';
  if (state === 'ready') {
    if (file.type.startsWith('image/')) return <a href={file.url} target="_blank" rel="noopener noreferrer"><img className="bz-msg-image" src={file.url} alt="Photo from the chat. Opens larger." /></a>;
    if (file.type.startsWith('audio/')) return <audio className="bz-msg-media" src={file.url} controls autoPlay aria-label={`The ${what}`} />;
    if (file.type.startsWith('video/')) return <video className="bz-msg-media" src={file.url} controls aria-label={`The ${what}`} />;
    return <a className="bz-btn bz-btn--secondary bz-btn--sm bz-msg-file" href={file.url} download={name || 'file'}>Save {name || 'the file'}</a>;
  }
  if (state === 'failed') return <div className="bz-msg-file bz-text-sm bz-text-secondary">{problem} <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" onClick={load}>Try again</button></div>;
  if (state === 'loading' && kind === 'photo') return <div className="bz-msg-image" role="status" aria-label="Loading the photo" />;
  return (
    <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm bz-msg-file" disabled={state === 'loading'} onClick={load}>
      {state === 'loading' ? 'Loading…' : `Open ${name || `the ${what}`}`}
    </button>
  );
}
