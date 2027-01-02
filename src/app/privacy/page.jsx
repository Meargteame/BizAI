import Link from 'next/link';
import { connection } from 'next/server';
import config from '#server/config.js';

export const metadata = { title: 'Privacy — Sellumi.ai', description: 'What Sellumi.ai saves, who can see it and how to have it deleted.', alternates: { canonical: '/privacy' } };

/** Describes what the code does. Change it together with the code. */
export default async function PrivacyPage() {
  await connection(); // the address below comes from the server's settings, which a build does not know
  const email = config.contactEmail;
  return (
    <div className="lp">
      <header className="lp-nav lp-wrap">
        <Link href="/" className="lp-logo"><img className="lp-logo-mark" src="/icon.svg" alt="" width="32" height="32" />Sellumi.ai</Link>
      </header>
      <main className="lp-wrap lp-legal">
        <h1>Privacy</h1>
        <p>Sellumi.ai helps shops answer their customers. This page says what is saved, who can see it and how to have it deleted. Last changed on 2 January 2027.</p>

        <h2>If you write to a shop</h2>
        <ul>
          <li><strong>What is saved:</strong> your messages and the answers. On Telegram also your name, username and Telegram number. On WhatsApp also your name and phone number. If you give them, your phone number, email, address, and what you order or book.</li>
          <li><strong>Who can see it:</strong> the shop you write to, and the people who run Sellumi.ai when they need to fix a problem. Other shops cannot see it.</li>
          <li><strong>An AI reads your messages.</strong> To write an answer, the newest messages of the chat are sent to Google&apos;s Gemini AI, together with the shop&apos;s information. Do not write passwords, card numbers or health details in a chat.</li>
          <li><strong>The shop&apos;s own assistant.</strong> When the people running a shop ask its AI about their business, names, phone numbers, what customers asked about and their orders are sent to Gemini to answer.</li>
          <li><strong>The AI can be wrong,</strong> and it decides nothing about you: the shop itself confirms orders and bookings. You can always ask for a person in the chat.</li>
          <li><strong>If you are under 16,</strong> ask a parent before you write.</li>
          <li><strong>On the shop page</strong>, your browser remembers the chat for 30 days, so that you find it again. Your internet address is used to limit misuse. Only a scrambled form of it is saved, and not with your chat.</li>
        </ul>

        <h2>If you use Sellumi.ai for your shop</h2>
        <ul>
          <li><strong>What is saved:</strong> your name, email, a scrambled form of your password, your shop&apos;s information, and your customers&apos; chats, contacts, orders and bookings. Also the messages you send us, and the number of a payment you report to us.</li>
          <li><strong>If you sign in with Google or Telegram:</strong> your name, your account number there, and your Google email or Telegram username. We cannot see your password, emails or chats there.</li>
          <li><strong>Your Telegram bot:</strong> its token is saved encrypted.</li>
          <li><strong>Your Telegram channel:</strong> if you add the bot to it, new posts are sent to Gemini to find products, and the products, prices and photos are saved. Remove the bot from the channel to stop this.</li>
          <li><strong>Pictures of products:</strong> everybody who has the link can see them, like the rest of your price list.</li>
          <li><strong>Your own Telegram account:</strong> nothing is read until you allow it. Then the chats you share with the bot in Telegram are saved and sent to Gemini to write drafts. You choose the chats in Telegram, and can stop this at any time under Integrations or by sending /stop to our bot. What was saved before stays until you ask us to delete it.</li>
          <li><strong>Helpers:</strong> people you invite to your shop see its chats, customers and orders until you remove them.</li>
          <li>Tell your customers that an AI helps you to answer, and only add contacts who agree to it.</li>
        </ul>

        <h2>Other companies</h2>
        <ul>
          <li><strong>Google</strong> provides the Gemini AI, the fonts on these pages and, if you choose it, signing in.</li>
          <li><strong>Telegram</strong> carries the messages of Telegram chats and, if you choose it, signing in.</li>
          <li><strong>WhatsApp</strong> (Meta) carries the messages of WhatsApp chats.</li>
          <li><strong>Vercel</strong> runs the app and <strong>Neon</strong> stores the data, both <strong>in the United States</strong>. An email provider sends our emails. Google can process messages in other countries too. The law there can protect your data less than the law in Ethiopia.</li>
          <li>We do not sell data or show advertising.</li>
        </ul>

        <h2>How long it is kept, and how to delete it</h2>
        <p>Chats and contacts are kept until the shop deletes them or you ask for it. A shop can delete a chat together with everything saved about that customer, including the shop&apos;s own assistant chats that name them. A shop owner can delete the whole account with everything in it under Settings, Account. Messages you delete in a shop owner&apos;s personal Telegram chat are deleted here too. Backup copies are overwritten after a while, at the latest after 30 days. Alerts that were already sent to the shop&apos;s Telegram stay there.</p>
        <p>To see your data, correct it or have it deleted, {email ? <>write to <a href={`mailto:${email}`}>{email}</a>. Say</> : <>ask the shop you wrote to. Say</>} which shop it was and the name or number you used, so that we can find it. You can also ask for a copy, or ask us to stop using your data. If we do not help you, you can complain to the Ethiopian Communications Authority.</p>
      </main>
    </div>
  );
}
