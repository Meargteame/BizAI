import React from 'react';
import { Link } from 'react-router-dom';
import LightFountain from '../components/LightFountain';
import {
  SparklesIcon, MessagesIcon, UsersIcon, CalendarIcon, PackageIcon, HomeIcon,
  GlobeIcon, SendIcon, PlusIcon, ZapIcon, BriefcaseIcon, ClockIcon,
} from '../components/icons/Icons';
import '../styles/landing.css';

const STEPS = [
  { icon: UsersIcon, title: 'Sign Up & Add Your Business', text: 'Create an account and enter your products, prices in Birr, opening hours and common questions.' },
  { icon: ZapIcon, title: 'Share or Connect', text: 'Share your chat page link, add the chat to your website, or connect your own Telegram bot.' },
  { icon: SparklesIcon, title: 'Let It Answer', text: 'BizAI replies to customers from your information. Step in yourself whenever you want.' },
];

const BUSINESSES = [
  { icon: PackageIcon, title: 'Shops', text: 'Answer price, stock and delivery questions.' },
  { icon: CalendarIcon, title: 'Salons & Clinics', text: 'Take appointment requests at any hour.' },
  { icon: BriefcaseIcon, title: 'Service Providers', text: 'Collect contact details from people who ask.' },
];

const FAQS = [
  ['Does it speak Amharic?', 'Yes. Customers can write in Amharic or English, and BizAI answers in the language they used.'],
  ['Do I need coding skills?', 'No. You fill in forms about your business and share a link. Connecting Telegram means pasting in the token of your bot.'],
  ['Can I reply to customers myself?', 'Yes. Open a web or Telegram chat and send your reply. The AI then pauses in that chat for 12 hours.'],
  ['Does it work with WhatsApp?', 'Not for replies yet. BizAI answers on your chat page, your website and Telegram.'],
  ['How does it know about my business?', 'It uses the products, prices, hours, policies and questions you enter. Update them whenever something changes.'],
];

const Logo = () => (
  <Link to="/" className="lp-logo"><span className="lp-logo-mark">B</span>BizAI</Link>
);

const Pill = ({ icon: Icon, children }) => (
  <span className="lp-pill"><Icon size={13} />{children}</span>
);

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
          <Link to="/login" className="lp-login">Log in</Link>
          <Link to="/register" className="lp-btn lp-btn--white">Sign Up</Link>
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
              <Link to="/register" className="lp-btn lp-btn--blue">Get Started</Link>
              <a href="#how" className="lp-btn lp-btn--white">See How It Works</a>
            </div>
          </div>
          <LightFountain />
          <div className="lp-wrap"><ProductPreview /></div>
        </section>

        <section id="how" className="lp-section lp-wrap">
          <div className="lp-center">
            <Pill icon={ZapIcon}>How It Works</Pill>
            <h2>Get Started in Just<br />a Few Simple Steps</h2>
            <p>One place for your business information, customer chats and bookings.</p>
          </div>
          <div className="lp-steps">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <div className="lp-card lp-step" key={title}>
                <div className="lp-step-top"><span><Icon size={16} /></span>STEP {i + 1}</div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
          <div className="lp-card lp-strip">
            <strong>Your chat page is ready as soon as you finish setup.</strong>
            <Link to="/register" className="lp-btn lp-btn--blue">Get Started</Link>
          </div>
        </section>

        <section id="features" className="lp-section lp-wrap">
          <div className="lp-split">
            <h2>Everything You Need to<br />Answer Your Customers</h2>
            <p>From the first question to a booked appointment, with you in control.</p>
          </div>
          <div className="lp-bento">
            <article className="lp-card">
              <div className="lp-art lp-art--channels" aria-hidden="true">
                <span><GlobeIcon size={18} /></span><span className="main"><SparklesIcon size={26} /></span><span><SendIcon size={18} /></span>
              </div>
              <h3>Web and Telegram</h3>
              <p>Share a chat link, add it to your website or connect your own Telegram bot.</p>
            </article>
            <article className="lp-card">
              <div className="lp-art lp-art--ask" aria-hidden="true">
                <div><span className="lp-dot-orb" />Which coffee do you recommend?</div><i /><i />
              </div>
              <h3>Answers From Your Own Information</h3>
              <p>Replies use the products, prices, hours and policies you enter.</p>
            </article>
            <article className="lp-card">
              <div className="lp-art lp-art--lang" aria-hidden="true">
                <div className="them" lang="am">ሰላም! ዋጋው ስንት ነው?</div>
                <div className="us" lang="am">ሰላም! 1 ኪሎ ቡና 850 ብር ነው።</div>
                <div className="them">Are you open on Sunday?</div>
              </div>
              <h3>Amharic and English</h3>
              <p>Customers write in the language they prefer and get an answer in the same one.</p>
            </article>
            <article className="lp-card">
              <div className="lp-art lp-art--book" aria-hidden="true">
                <div className="lp-orb"><CalendarIcon size={28} /></div>
                <span><ClockIcon size={13} />Tomorrow, 10:00</span>
              </div>
              <h3>Leads and Appointments</h3>
              <p>Contact details and booking requests arrive in your dashboard to confirm.</p>
            </article>
          </div>
        </section>

        <section id="business" className="lp-section lp-wrap">
          <div className="lp-split">
            <h2>Built for Every Type<br />of Business</h2>
            <p>Made for small and medium businesses in Ethiopia.</p>
          </div>
          <div className="lp-card lp-business">
            <div>
              <h3>Cafés & Coffee Sellers</h3>
              <ul>
                <li>Share your menu and prices in Birr</li>
                <li>Explain delivery areas and payment</li>
                <li>Take requests for tastings and visits</li>
              </ul>
            </div>
            <div className="lp-business-list">
              {BUSINESSES.map(({ icon: Icon, title, text }) => (
                <div key={title}><span><Icon size={18} /></span><div><h4>{title}</h4><p>{text}</p></div></div>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="lp-faq">
          <div className="lp-wrap">
            <div>
              <h2>Frequently Asked<br />Questions</h2>
              <p>The things owners usually want to know first.</p>
              <Link to="/register" className="lp-btn lp-btn--white">Get Started</Link>
            </div>
            <div>
              {FAQS.map(([q, a]) => (
                <details key={q} name="faq"><summary>{q}<PlusIcon size={16} /></summary><p>{a}</p></details>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-cta">
          <div className="lp-curtain" />
          <div className="lp-wrap lp-center">
            <span className="lp-dot-orb lp-dot-orb--lg" />
            <h2>Never Miss a Customer</h2>
            <p>Set up your assistant and share your chat page today.</p>
            <Link to="/register" className="lp-btn lp-btn--white">Create Your Account</Link>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap">
          <div><Logo /><p>Your AI business assistant, for Ethiopian businesses.</p></div>
          <nav aria-label="Footer">
            <a href="#how">How It Works</a><a href="#features">Features</a><a href="#faq">FAQ</a>
            <Link to="/login">Log in</Link><Link to="/register">Sign Up</Link>
          </nav>
        </div>
        <div className="lp-wordmark" aria-hidden="true">BizAI</div>
      </footer>
    </div>
  );
}
