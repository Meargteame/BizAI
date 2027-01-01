'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  SparklesIcon, MessagesIcon, UsersIcon, CalendarIcon, PackageIcon, HomeIcon,
  GlobeIcon, SendIcon, PlusIcon, ZapIcon, ClockIcon, HeartIcon, PhoneIcon,
} from '@/components/icons/Icons';

const STEPS = [
  { icon: UsersIcon, title: 'Paste Your Products', text: 'Copy posts from your Telegram channel or your price list. Sellumi.ai finds the products and prices, and you check them.' },
  { icon: ZapIcon, title: 'Connect Telegram', text: 'Use your own Telegram account or a bot. You also get a shop page link for Instagram and TikTok.' },
  { icon: SparklesIcon, title: 'Let It Answer', text: 'In your own account, Sellumi.ai writes drafts and you send them. Your bot and shop page can answer by themselves.' },
];

const BUSINESSES = [
  {
    icon: PackageIcon, name: 'Fashion & Shoes', short: 'Prices, sizes and colours, answered at once.',
    points: ['Give the right price for every item', 'Answer about the sizes and colours you listed', 'Collect a phone number for the order'],
    ask: 'Do you have the black shoes in size 42?', answer: 'Yes, we do. They are 3,200 Birr.',
  },
  {
    icon: HeartIcon, name: 'Cosmetics & Perfume', short: 'The same questions, without typing them again.',
    points: ['Share prices and what is available', 'Explain delivery and payment', 'Call you when someone needs advice'],
    ask: 'Do you deliver to Bole?', answer: 'Yes, we deliver to Bole the same day.',
  },
  {
    icon: PhoneIcon, name: 'Phones & Accessories', short: 'Changing prices, always from your latest list.',
    points: ['Paste a new price list when prices change', 'Say what is sold out', 'Pass serious buyers on to you'],
    ask: 'How much is the Samsung A15?', answer: 'The Samsung A15 128GB is 18,500 Birr.',
  },
  {
    icon: CalendarIcon, name: 'Salons, Cafés & Services', short: 'Take booking requests at any hour.',
    points: ['Explain your services and prices', 'Take requests for a day and time', 'You confirm each one yourself'],
    ask: 'Can I come on Friday at 4?', answer: 'Yes, we are open then. Send your request and the owner will confirm it.',
  },
];

const FAQS = [
  ['Does it speak Amharic?', 'Yes. Customers can write in Amharic or English, and Sellumi.ai answers in the language they used.'],
  ['Do I need coding skills?', 'No. You paste your products and share a link. To connect Telegram you create a bot in Telegram and paste in its token.'],
  ['Can I reply to customers myself?', 'Yes. Open a web or Telegram chat and send your reply. The AI then pauses in that chat for 12 hours.'],
  ['Can I check answers before they are sent?', 'Yes. Sellumi.ai can write a draft and wait for your OK, on your shop page, your Telegram bot or your own Telegram account.'],
  ['Can it give a wrong price?', 'Every amount in an answer is compared with the prices and texts you entered before it is sent. If one does not match, you get the question instead.'],
  ['Does it work with WhatsApp?', 'Not for replies yet. Sellumi.ai answers on your shop page, your website and Telegram.'],
  ['How does it know about my business?', 'It uses the products, prices, hours and questions you enter. Update them whenever something changes.'],
];

const Logo = () => (
  <Link href="/" className="lp-logo"><img className="lp-logo-mark" src="/icon.svg" alt="" width="32" height="32" />Sellumi.ai</Link>
);

const Pill = ({ icon: Icon, glow, children }) => (
  <span className={`lp-pill${glow ? ' lp-pill--glow' : ''}`}><Icon size={13} />{children}</span>
);

/** The small round assistant mark in the examples. */
const Iris = () => <span className="lp-iris"><SparklesIcon size={14} /></span>;

function Features() {
  return (
    <div className="lp-bento">
      <article className="lp-tile">
        <div className="lp-art lp-art--orbit" aria-hidden="true">
          <i /><i /><i />
          <span className="far"><CalendarIcon size={17} /></span>
          <span><GlobeIcon size={19} /></span>
          <span className="lp-core"><SparklesIcon size={30} /></span>
          <span><SendIcon size={19} /></span>
          <span className="far"><UsersIcon size={17} /></span>
        </div>
        <h3>In Your Own Telegram</h3>
        <p>Customers keep writing to you. Sellumi.ai drafts the answer, and nothing is sent until you say so.</p>
      </article>

      <article className="lp-tile">
        <div className="lp-art lp-art--ask" aria-hidden="true">
          <div className="lp-beam"><Iris />Which coffee do you recommend?</div>
          <div className="lp-stack"><span>Yirgacheffe. 1 kg is 850 Birr.</span><i /><i /><i /></div>
        </div>
        <h3>Answers From Your Own Information</h3>
        <p>Replies use your products, hours and common questions. Every price is checked before it is sent.</p>
      </article>

      <article className="lp-tile lp-tile--lit">
        <div className="lp-art lp-art--lang" aria-hidden="true">
          <div className="lp-glass">
            <p>Hello! How much is 1 kg of coffee?</p>
            <i /><i /><i /><i />
            <div><Iris /><span>Hello! 1 kg of coffee is 850 Birr.</span></div>
          </div>
        </div>
        <h3>Amharic and English</h3>
        <p>Customers write in the language they prefer and get an answer in the same one.</p>
      </article>

      <article className="lp-tile">
        <div className="lp-art lp-art--book" aria-hidden="true">
          <span className="lp-core lp-core--big"><CalendarIcon size={44} /></span>
          <small><ClockIcon size={13} />Tomorrow, 10:00</small>
        </div>
        <h3>Leads and Appointments</h3>
        <p>Contact details and booking requests arrive in your dashboard to confirm.</p>
      </article>
    </div>
  );
}

function UseCases() {
  const [chosen, setChosen] = useState(0);
  const { name, points, ask, answer } = BUSINESSES[chosen];
  return (
    <div className="lp-business">
      <div className="lp-business-main" aria-live="polite">
        <h3>{name}</h3>
        <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
        <div className="lp-talk" key={name}>
          <small>Example chat</small>
          <p className="them">{ask}</p>
          <p className="us"><Iris />{answer}</p>
        </div>
      </div>
      <div className="lp-business-list">
        {BUSINESSES.map(({ icon: Icon, name: title, short }, i) => (
          <button type="button" key={title} aria-pressed={i === chosen} onClick={() => setChosen(i)}>
            <Icon size={24} /><span><strong>{title}</strong>{short}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ProductPreview() {
  const nav = [[HomeIcon, 'Dashboard'], [SparklesIcon, 'AI Co-Pilot'], [UsersIcon, 'Leads'], [CalendarIcon, 'Appointments'], [PackageIcon, 'Products'], [MessagesIcon, 'Conversations']];
  const cards = [['Conversations today', 12], ['New leads today', 4], ['Upcoming appointments', 3], ['Need follow-up', 2]];
  const chats = [['Abebe', 'Telegram', 'Do you deliver to Bole?'], ['Hana', 'Web', 'How much is it?'], ['Dawit', 'Web', 'Can I book a tasting?']];
  return (
    <div className="lp-frame" role="img" aria-label="Example of the Sellumi.ai dashboard showing chats, leads and appointments for a coffee shop">
      <div className="lp-browser">
        <div className="lp-browser-bar"><i /><i /><i /><span /></div>
        <div className="lp-app">
          <div className="lp-app-side">
            <strong>Lucy Coffee</strong>
            {nav.map(([Icon, label], i) => <div key={label} className={i === 0 ? 'on' : ''}><Icon size={14} />{label}</div>)}
          </div>
          <div className="lp-app-main">
            <div className="lp-app-title">Overview <small>Example data</small></div>
            <div className="lp-app-cards">
              {cards.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}
            </div>
            <div className="lp-app-row">
              <div className="lp-app-panel">
                <h4>Recent conversations</h4>
                {chats.map(([name, channel, text]) => (
                  <div className="lp-app-chat" key={name}><b>{name}</b><em>{channel}</em><span>{text}</span></div>
                ))}
              </div>
              <div className="lp-app-panel lp-app-ai">
                <h4>AI Co-Pilot</h4>
                <div className="lp-orb"><SparklesIcon size={24} /></div>
                <p>Ask about your leads, or draft a follow-up</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="lp">
      <header className="lp-nav lp-wrap">
        <Logo />
        <nav aria-label="Main">
          <a href="#how">How It Works</a>
          <a href="#features">Features</a>
          <a href="#business">Use Cases</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="lp-nav-actions">
          <Link href="/login" className="lp-login">Log in</Link>
          <Link href="/register" className="lp-btn lp-btn--white">Sign Up</Link>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-curtain" />
          <div className="lp-hero-text lp-wrap">
            <Pill icon={SparklesIcon}>Answers in Amharic and English</Pill>
            <h1>Turn Conversations<br />Into Customers</h1>
            <p>For shops that sell on Telegram. Sellumi.ai answers “How much is it?” from your own price list, day and night, and calls you when a buyer needs you.</p>
            <div className="lp-actions">
              <Link href="/register" className="lp-btn lp-btn--blue">Get Started</Link>
              <a href="#how" className="lp-btn lp-btn--white">See How It Works</a>
            </div>
          </div>
          <div className="lp-wrap"><ProductPreview /></div>
        </section>

        <section id="how" className="lp-section lp-wrap">
          <div className="lp-center">
            <Pill icon={ZapIcon} glow>How It Works</Pill>
            <h2>Get Started in Just<br />a Few Simple Steps</h2>
            <p>You need your products and a Telegram account.</p>
          </div>
          <div className="lp-steps">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <div className="lp-step" key={title}>
                <div className="lp-step-top"><span><Icon size={18} /></span>STEP {i + 1}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
          <div className="lp-strip">
            <strong>Your shop page is ready as soon as you finish setup.</strong>
            <Link href="/register" className="lp-btn lp-btn--blue">Get Started</Link>
          </div>
        </section>

        <section id="features" className="lp-section lp-wrap">
          <div className="lp-split">
            <h2>Everything You Need to<br />Answer Your Customers</h2>
            <p>From the first question to a serious buyer, with you in control.</p>
          </div>
          <Features />
        </section>

        <section id="business" className="lp-section lp-wrap">
          <div className="lp-split">
            <h2>Built for Shops That<br />Sell in Chats</h2>
            <p>Made for small businesses in Ethiopia. Pick yours.</p>
          </div>
          <UseCases />
        </section>

        <section className="lp-control">
          <div className="lp-folds" />
          <div className="lp-wrap lp-center">
            <h2>Step In Whenever<br />You Want</h2>
            <div className="lp-takeover">
              <header><span className="lp-initials">HB</span><strong>Hana Bekele</strong><small>Telegram · Example chat</small></header>
              <p className="them">Can I speak to the owner about a monthly order?</p>
              <p className="us">Hi Hana, this is Sara, the owner. How many kilos do you need?</p>
              <footer><ClockIcon size={14} />You replied, so the AI stays quiet in this chat for 12 hours.</footer>
            </div>
          </div>
        </section>

        <section id="faq" className="lp-faq">
          <div className="lp-wrap">
            <div>
              <h2>Frequently Asked<br />Questions</h2>
              <p>The things owners usually want to know first.</p>
              <Link href="/register" className="lp-btn lp-btn--white">Get Started</Link>
            </div>
            <div>
              {FAQS.map(([q, a], i) => (
                <details key={q} name="faq" open={i === 0}><summary>{q}<PlusIcon size={16} /></summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <div className="lp-end">
        <div className="lp-folds" />
        <div className="lp-end-frame">
          <section className="lp-center">
            <span className="lp-iris lp-iris--big" />
            <h2>Never Miss a Customer</h2>
            <p>Set up your assistant and share your shop page today.</p>
            <Link href="/register" className="lp-btn lp-btn--white">Create Your Account</Link>
          </section>
          <footer className="lp-footer">
            <div><Logo /><p>Your AI sales assistant, for Ethiopian shops.</p></div>
            <nav aria-label="Product">
              <strong>Product</strong>
              <a href="#how">How It Works</a><a href="#features">Features</a><a href="#business">Use Cases</a><a href="#faq">FAQ</a>
            </nav>
            <nav aria-label="Account">
              <strong>Account</strong>
              <Link href="/login">Log in</Link><Link href="/register">Sign Up</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link>
            </nav>
          </footer>
        </div>
        <div className="lp-wordmark" aria-hidden="true">Sellumi.ai</div>
      </div>
    </div>
  );
}
