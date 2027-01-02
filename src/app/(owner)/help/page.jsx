'use client';

import { useState } from 'react';
import Link from 'next/link';
import Layout from '@/components/layout/Layout';
import { Field } from '@/components/ui/parts';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';

const open = (to, text) => <Link className="bz-link" href={to}>{text}</Link>;

/** [question, answer]. Short: whoever reads this is busy. */
const ANSWERS = [
  ['How do I get my first customers?', <>Share your links from the {open('/dashboard', 'Dashboard')}: in your Telegram channel, your bio, or with a friend to try it.</>],
  ['How do I answer a customer myself?', <>Write in {open('/conversations', 'Conversations')}, or reply to the alert in Telegram. The AI then stays quiet in that chat for 12 hours.</>],
  ['The AI said something wrong. What now?', <>Correct it in {open('/products', 'Products')} or add the right answer under {open('/settings?tab=faqs', 'FAQs')}. The AI uses it from the next message on.</>],
  ['How do I change a price?', <>Edit it in {open('/products', 'Products')}. If your channel is connected, a new post with the price is enough.</>],
  ['How does an order work?', <>The customer asks, and you press Confirm in Telegram or in {open('/orders', 'Orders')}. Then they hear how to pay. Nothing is final before that.</>],
  ['How do I know that a customer has paid?', 'Look in your telebirr or bank app. A photo of a receipt is not proof. Then press Paid.'],
  ['Can I stop the AI for a while?', <>Yes, for one chat in {open('/conversations', 'Conversations')}, or for the whole shop in {open('/settings', 'Settings')}.</>],
  ['Can somebody help me answer?', <>Yes. Invite them under {open('/settings?tab=team', 'Team')}.</>],
];

function Feedback() {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const { user } = useAuth();
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/feedback', { text });
      setSent(true);
      setText('');
    } catch (err) {
      setError(err.response?.data?.error || 'Your message could not be sent. Please try again.');
    }
    setBusy(false);
  };
  return (
    <form className="bz-card bz-stack" onSubmit={submit}>
      <div>
        <h2 className="bz-card-title">Write to us</h2>
        <p className="bz-text-secondary">A question, a problem or a wish.{user?.email && <> We answer at {user.email}.</>}</p>
      </div>
      <Field label="Your message"><textarea className="bz-textarea" rows={4} required maxLength={2000} value={text} onChange={(e) => { setText(e.target.value); setSent(false); }} /></Field>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      {sent && <div className="bz-success-box" role="status">Thank you! We have your message.</div>}
      <div className="bz-row--end"><button type="submit" className="bz-btn bz-btn--primary" disabled={busy || !text.trim()}>{busy ? 'Sending…' : 'Send'}</button></div>
    </form>
  );
}

export default function HelpPage() {
  const { setUser } = useAuth();
  return (
    <Layout title="Help">
      <div className="bz-stack" style={{ maxWidth: 680 }}>
        <div className="bz-card bz-help">
          {ANSWERS.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        </div>
        <button type="button" className="bz-btn bz-btn--secondary" style={{ alignSelf: 'flex-start' }} onClick={() => setUser((u) => ({ ...u, tour_seen: false }))}>Show the tour</button>
        <Feedback />
      </div>
    </Layout>
  );
}
