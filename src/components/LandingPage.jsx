'use client';

import { useState } from 'react';
import Link from 'next/link';
import LightFountain from '@/components/LightFountain';
import {
  SparklesIcon, MessagesIcon, UsersIcon, CalendarIcon, PackageIcon, HomeIcon,
  GlobeIcon, SendIcon, PlusIcon, ZapIcon, BriefcaseIcon, ClockIcon, CoffeeIcon,
} from '@/components/icons/Icons';

const STEPS = [
  { icon: UsersIcon, title: 'Sign Up & Add Your Business', text: 'Create an account and enter your products, prices in Birr, opening hours and common questions.' },
  { icon: ZapIcon, title: 'Share or Connect', text: 'Share your chat page link, add the chat to your website, or connect your own Telegram bot.' },
  { icon: SparklesIcon, title: 'Let It Answer', text: 'BizAI replies to customers from your information. Step in yourself whenever you want.' },
];

const BUSINESSES = [
  {
    icon: CoffeeIcon, name: 'Cafés & Coffee Sellers', short: 'Share menus, prices and tastings.',
    points: ['Share your menu and prices in Birr', 'Explain delivery areas and payment', 'Take requests for tastings and visits'],
    ask: 'Do you deliver to Bole?', answer: 'Yes, we deliver to Bole the same day.',
  },
  {
    icon: PackageIcon, name: 'Shops', short: 'Answer price, stock and delivery questions.',
    points: ['Give the right price for every product', 'Say what is available today', 'Collect a phone number for the order'],
    ask: 'ጥቁር ጫማ 42 ቁጥር አለ?', answer: 'አዎ፣ አለ። ዋጋው 3,200 ብር ነው።',
  },
  {
    icon: CalendarIcon, name: 'Salons & Clinics', short: 'Take appointment requests at any hour.',
    points: ['Explain your services and prices', 'Take requests for a day and time', 'You confirm each one yourself'],
    ask: 'Can I come on Friday at 4?', answer: 'Yes, we are open then. Send your request and the owner will confirm it.',
  },
  {
    icon: BriefcaseIcon, name: 'Service Providers', short: 'Collect contact details from people who ask.',
    points: ['Answer the first questions for you', 'Collect names and phone numbers', 'Write a follow-up message to send'],
    ask: 'How much is a website?', answer: 'Prices start at 25,000 Birr. Leave your number and we will call you.',
  },
];

const FAQS = [
  ['Does it speak Amharic?', 'Yes. Customers can write in Amharic or English, and BizAI answers in the language they used.'],
  ['Do I need coding skills?', 'No. You fill in forms about your business and share a link. Connecting Telegram means pasting in the token of your bot.'],
  ['Can I reply to customers myself?', 'Yes. Open a web or Telegram chat and send your reply. The AI then pauses in that chat for 12 hours.'],
  ['Can I check answers before they are sent?', 'Yes. BizAI can write a draft and wait for your OK, on your chat page, your Telegram bot or your own Telegram account.'],
  ['Does it work with WhatsApp?', 'Not for replies yet. BizAI answers on your chat page, your website and Telegram.'],
  ['How does it know about my business?', 'It uses the products, prices, hours, policies and questions you enter. Update them whenever something changes.'],
];

const Logo = () => (
  <Link href="/" className="lp-logo"><span className="lp-logo-mark">B</span>BizAI</Link>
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
        <h3>Web and Telegram</h3>
        <p>Share a chat link, add it to your website or connect your own Telegram bot.</p>
      </article>

      <article className="lp-tile">
        <div className="lp-art lp-art--ask" aria-hidden="true">
          <div className="lp-beam"><Iris />Which coffee do you recommend?</div>
          <div className="lp-stack"><span>Yirgacheffe. 1 kg is 850 Birr.</span><i /><i /><i /></div>
        </div>
        <h3>Answers From Your Own Information</h3>
        <p>Replies use the products, prices, hours and policies you enter.</p>
      </article>

      <article className="lp-tile lp-tile--lit">
        <div className="lp-art lp-art--lang" aria-hidden="true">
          <div className="lp-glass">
            <p lang="am">ሰላም! 1 ኪሎ ቡና ስንት ነው?</p>
            <i /><i /><i /><i />
            <div><Iris /><span lang="am">ሰላም! 1 ኪሎ ቡና 850 ብር ነው።</span></div>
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
  const chats = [['Abebe', 'Telegram', 'Do you deliver to Bole?'], ['Hana', 'Web', 'ዋጋው ስንት ነው?'], ['Dawit', 'Web', 'Can I book a tasting?']];
  return (
    <div className="lp-frame" role="img" aria-label="Example of the BizAI dashboard showing chats, leads and appointments for a coffee shop">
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
            <p>BizAI answers your customers day and night, collects their details and takes appointment requests, on Telegram and the web.</p>
            <div className="lp-actions">
              <Link href="/register" className="lp-btn lp-btn--blue">Get Started</Link>
              <a href="#how" className="lp-btn lp-btn--white">See How It Works</a>
            </div>
          </div>
          <LightFountain />
          <div className="lp-wrap"><ProductPreview /></div>
        </section>

        <section id="how" className="lp-section lp-wrap">
          <div className="lp-center">
            <Pill icon={ZapIcon} glow>How It Works</Pill>
            <h2>Get Started in Just<br />a Few Simple Steps</h2>
            <p>One place for your business information, customer chats and bookings.</p>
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
            <strong>Your chat page is ready as soon as you finish setup.</strong>
            <Link href="/register" className="lp-btn lp-btn--blue">Get Started</Link>
          </div>
        </section>

        <section id="features" className="lp-section lp-wrap">
          <div className="lp-split">
            <h2>Everything You Need to<br />Answer Your Customers</h2>
            <p>From the first question to a booked appointment, with you in control.</p>
          </div>
          <Features />
        </section>

        <section id="business" className="lp-section lp-wrap">
          <div className="lp-split">
            <h2>Built for Every Type<br />of Business</h2>
            <p>Made for small and medium businesses in Ethiopia. Pick yours.</p>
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
            <p>Set up your assistant and share your chat page today.</p>
            <Link href="/register" className="lp-btn lp-btn--white">Create Your Account</Link>
          </section>
          <footer className="lp-footer">
            <div><Logo /><p>Your AI business assistant, for Ethiopian businesses.</p></div>
            <nav aria-label="Product">
              <strong>Product</strong>
              <a href="#how">How It Works</a><a href="#features">Features</a><a href="#business">Use Cases</a><a href="#faq">FAQ</a>
            </nav>
            <nav aria-label="Account">
              <strong>Account</strong>
              <Link href="/login">Log in</Link><Link href="/register">Sign Up</Link>
            </nav>
          </footer>
        </div>
        <div className="lp-wordmark" aria-hidden="true">BizAI</div>
      </div>
    </div>
  );
}
