import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api';

/** One short sentence for each menu entry, in the order of the menu. */
const STEPS = [
  ['/dashboard', 'Dashboard', 'Your day at a glance, and your shop link to share.'],
  ['/conversations', 'Conversations', 'Every customer chat. You can answer yourself.'],
  ['/orders', 'Orders', 'Confirm orders and mark them paid.'],
  ['/leads', 'Leads', 'People who are interested, with their phone numbers.'],
  ['/appointments', 'Appointments', 'Booking requests for you to confirm.'],
  ['/products', 'Products', 'Start here. The AI answers from your products and prices.'],
  ['/ai', 'AI Co-Pilot', 'Ask about your sales, leads and stock.'],
  ['/integrations', 'Integrations', 'Connect your Telegram.'],
  ['/settings', 'Settings', 'Your shop details, hours, design and team.'],
  ['/help', 'Help', 'Common questions, and this tour again.'],
];

const entry = (to) => document.querySelector(`#bz-sidebar .bz-sidebar-nav a[href="${to}"]`);

/**
 * Shown once to each person, and again from Help. It lights up one menu entry at
 * a time. On a phone the menu is closed, so there is only the card.
 */
export default function Tour() {
  const { user, setUser } = useAuth();
  const [at, setAt] = useState(0);
  const [spot, setSpot] = useState(null);
  const dialog = useRef(null);
  const card = useRef(null);
  const next = useRef(null);
  // A helper's menu has no Integrations. The menu itself is not drawn yet here.
  const steps = [[null, 'Welcome to Sellumi.ai', 'A quick look around. It takes a minute.'], ...STEPS.filter(([to]) => to !== '/integrations' || user.role !== 'helper')
    .map(([to, title, text]) => [to, title, to === '/settings' && user.role === 'helper' ? 'Common answers, your team and your account.' : text])];
  const [to, title, text] = steps[at];
  const last = at === steps.length - 1;

  useEffect(() => {
    const el = dialog.current;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      // The dialog has left the page by now, so the browser does not do this by itself
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => { next.current.focus(); }, [at]);

  useLayoutEffect(() => {
    const place = () => {
      const target = to && entry(to);
      target?.scrollIntoView({ block: 'nearest' });
      const box = target?.getBoundingClientRect();
      if (!box?.width) { setSpot(null); return; }
      const top = Math.max(12, Math.min(box.top - 12, window.innerHeight - card.current.offsetHeight - 12));
      setSpot({ top: box.top, left: box.left, width: box.width, height: box.height, card: { top, left: box.right + 24 } });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [to]);

  const finish = () => {
    setUser((u) => ({ ...u, tour_seen: true }));
    // If this is lost, the tour shows once more another day. Nothing to tell.
    api.post('/auth/tour').catch(() => {});
  };

  return (
    <dialog ref={dialog} className={`bz-tour${spot ? '' : ' bz-tour--middle'}`} aria-labelledby="bz-tour-title" onCancel={(e) => { e.preventDefault(); finish(); }}>
      {spot && <div className="bz-tour-spot" style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }} />}
      <div className="bz-tour-card" ref={card} style={spot?.card}>
        <h2 id="bz-tour-title">{title}</h2>
        <p aria-live="polite">{text}</p>
        <div className="bz-tour-foot">
          <small>{at > 0 && `${at} of ${steps.length - 1}`}</small>
          {!last && <button type="button" className="bz-btn bz-btn--ghost bz-btn--sm" onClick={finish}>Skip</button>}
          <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" ref={next} onClick={() => (last ? finish() : setAt(at + 1))}>{last ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </dialog>
  );
}
