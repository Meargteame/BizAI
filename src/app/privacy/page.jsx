import Link from 'next/link';
import { connection } from 'next/server';
import config from '#server/config.js';

export const metadata = { title: 'Privacy — BizAI', description: 'What BizAI saves, who can see it and how to have it deleted.' };

/** Describes what the code does. Change it together with the code. */
export default async function PrivacyPage() {
  await connection(); // the address below comes from the server's settings, which a build does not know
  const email = config.contactEmail;
  return (
    <div className="lp">
      <header className="lp-nav lp-wrap">
        <Link href="/" className="lp-logo"><span className="lp-logo-mark">B</span>BizAI</Link>
      </header>
      <main className="lp-wrap lp-legal">
        <h1>Privacy</h1>
        <p>BizAI helps shops answer their customers. This page says what is saved, who can see it and how to have it deleted. Last changed on 31 December 2026.</p>

        <h2>If you write to a shop</h2>
        <ul>
          <li><strong>What is saved:</strong> your messages and the answers. On Telegram also your name, username and Telegram number. On WhatsApp also your name and phone number. If you give them, your phone number, email and booking details.</li>
          <li><strong>Who can see it:</strong> the shop you write to, and the people who run BizAI when they need to fix a problem. Other shops cannot see it.</li>
          <li><strong>An AI reads your messages.</strong> To write an answer, the newest messages of the chat are sent to Google&apos;s Gemini AI, together with the shop&apos;s information. Do not write passwords, card numbers or health details in a chat.</li>
          <li><strong>On the chat page</strong>, your browser remembers the chat until you close the tab. Your internet address is used to limit misuse and is not saved with your chat.</li>
        </ul>

        <h2>If you use BizAI for your shop</h2>
        <ul>
          <li><strong>What is saved:</strong> your name, email, a scrambled form of your password, your shop&apos;s information, and your customers&apos; chats, contacts and bookings.</li>
          <li><strong>If you sign in with Google or Telegram:</strong> your name, your account number there, and your Google email or Telegram username. We cannot see your password, emails or chats there.</li>
          <li><strong>Your Telegram bot:</strong> its token is saved encrypted.</li>
          <li><strong>Your own Telegram account:</strong> nothing is read until you allow it. Then the chats you share with the bot in Telegram are saved and sent to Gemini to write drafts. You choose the chats in Telegram, and can stop this at any time under Integrations. What was saved before stays until you ask us to delete it.</li>
          <li>Tell your customers that an AI helps you to answer, and only add contacts who agree to it.</li>
        </ul>

        <h2>Other companies</h2>
        <ul>
          <li><strong>Google</strong> provides the Gemini AI, the fonts on these pages and, if you choose it, signing in.</li>
          <li><strong>Telegram</strong> carries the messages of Telegram chats and, if you choose it, signing in.</li>
          <li><strong>WhatsApp</strong> (Meta) carries the messages of WhatsApp chats.</li>
          <li>Our server and email providers store and send data for us. Data can be processed outside Ethiopia.</li>
          <li>We do not sell data or show advertising.</li>
        </ul>

        <h2>How long it is kept, and how to delete it</h2>
        <p>Chats and contacts are kept until the shop deletes them or you ask for it. A shop can delete a chat together with everything saved about that customer. Messages you delete in a shop owner&apos;s personal Telegram chat are deleted here too. Backups are overwritten after about 14 days.</p>
        <p>To see your data, correct it or have it deleted, {email ? <>write to <a href={`mailto:${email}`}>{email}</a>. Say</> : <>ask the shop you wrote to. Say</>} which shop it was and the name or number you used, so that we can find it.</p>
      </main>
    </div>
  );
}
