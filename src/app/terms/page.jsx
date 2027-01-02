import Link from 'next/link';
import { connection } from 'next/server';
import config from '#server/config.js';
import { billing } from '#server/services/shopStatus.js';

export const metadata = { title: 'Terms of Service — Sellumi.ai', description: 'The rules for using Sellumi.ai, for shops and for their customers.', alternates: { canonical: '/terms' } };

/** Describes what the code does. Change it together with the code. */
export default async function TermsPage() {
  await connection(); // the address below comes from the server's settings, which a build does not know
  const email = config.contactEmail;
  const terms = billing();
  return (
    <div className="lp">
      <header className="lp-nav lp-wrap">
        <Link href="/" className="lp-logo"><img className="lp-logo-mark" src="/icon.svg" alt="" width="32" height="32" />Sellumi.ai</Link>
      </header>
      <main className="lp-wrap lp-legal">
        <h1>Terms of Service</h1>
        <p>These are the rules for using Sellumi.ai, a service that helps shops answer their customers with an AI. By creating an account or writing in a chat, you agree to them. Our <Link href="/privacy">privacy page</Link> says what is saved about you. Last changed on 31 December 2026.</p>

        <h2>If you write to a shop</h2>
        <ul>
          <li><strong>You buy from the shop, not from Sellumi.ai.</strong> The shop is responsible for its products, prices, delivery, refunds and bookings. Sellumi.ai only passes your order on. An order counts when the shop confirms it, and you pay the shop directly.</li>
          <li><strong>An AI can answer you, and it can be wrong.</strong> Ask the shop to confirm the price and other details before you pay.</li>
          <li><strong>A booking is only a request</strong> until the shop confirms it.</li>
        </ul>

        <h2>If you use Sellumi.ai for your shop</h2>
        <ul>
          <li><strong>Your account:</strong> you must be at least 18 and allowed to act for the shop. Give correct information, keep your password secret, and tell us if someone else gets into your account. You are responsible for what is done with it.</li>
          <li><strong>Your information:</strong> keep your products, prices, opening hours and answers correct. The AI answers from them.</li>
          <li><strong>The AI&apos;s answers:</strong> amounts are checked against what you entered, but mistakes are still possible. Read your chats regularly. If you want to see answers before they are sent, turn on drafts in Settings.</li>
          <li><strong>Your customers:</strong> tell them that an AI helps you to answer, use their details only to serve them, and follow the laws on trade, consumers and personal data. Send no messages that people did not ask for.</li>
          <li><strong>Telegram and WhatsApp:</strong> if you connect them, their own rules apply too. They can limit or close an account, and we cannot change that.</li>
        </ul>

        <h2>What is not allowed</h2>
        <ul>
          <li>Selling or promoting anything illegal, or cheating or threatening people.</li>
          <li>Pretending to be another person or shop.</li>
          <li>Using it for a shop that sells mainly to children, or for medical, legal or emergency advice.</li>
          <li>Sending spam or harmful files, breaking into the service, going around its limits, or looking at other people&apos;s data.</li>
        </ul>

        <h2>What belongs to whom</h2>
        <p>Your shop&apos;s information and chats stay yours. You allow us to save them and use them, also through the companies named on the privacy page, only as needed to run the service for you. The Sellumi.ai software, name and design stay ours.</p>

        <h2>Price</h2>
        {terms
          ? <p>New shops try Sellumi.ai free for {terms.trial_days} days. After that it costs {terms.price.toLocaleString('en-US')} Birr a month, paid in advance. Nothing is taken from you by itself. When a plan has ended, the AI stops answering a few days later, and your shop and its chats stay. If the price changes, we will tell you first.</p>
          : <p>Using Sellumi.ai is free at the moment, within its daily limits. If that changes, we will tell you before you have to pay anything, and you can decide then.</p>}

        <h2>Stopping</h2>
        <p>You can stop at any time and delete your account with everything in it under Settings, Account. We can pause or close an account that breaks these rules or puts others in danger. When we can, we will tell you why, and first give you the chance to put it right.</p>

        <h2>What we can and cannot promise</h2>
        <p>We work to keep Sellumi.ai running and correct, but it is offered as it is. It can be interrupted, and answers can be late, missing or wrong. As far as the law allows, we are not responsible for lost sales or profit, for what a shop and its customers agree, or for problems at other companies such as Telegram, WhatsApp or Google. Nothing here takes away rights that the law gives you.</p>

        <h2>Changes, law and contact</h2>
        <p>If we change these terms, we will change the date at the top, and tell shop owners before an important change. The law of Ethiopia applies. If there is a problem, please talk to us first{email ? <>: write to <a href={`mailto:${email}`}>{email}</a></> : null}.</p>
      </main>
    </div>
  );
}
