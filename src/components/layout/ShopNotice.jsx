import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { plural } from '@/lib/format';
import { AlertIcon, ArrowRightIcon } from '../icons/Icons';

const SOON_DAYS = 5;

/** [text, link, label of the link] when something stops the whole shop, or soon will. */
function noticeFor(business) {
  const { plan } = business;
  const ended = plan?.is_trial ? 'Your free trial has ended' : 'Your plan has ended';
  if (plan?.problem === 'paused') {
    return [`Your shop is paused. The AI answers nobody, and customers cannot open your pages.${plan.reason ? ` Reason: ${plan.reason}` : ''}`, ...(plan.contact ? [`mailto:${plan.contact}`, 'Write to us'] : [])];
  }
  if (plan?.problem === 'unpaid') return [`${ended}, so the AI answers nobody.`, '/settings?tab=plan', 'See my plan'];
  if (business.ai_enabled === false) return ['The AI is off. You answer your customers yourself.', '/settings', 'Turn it on'];
  if (plan?.days_left === null || plan?.days_left === undefined || plan.days_left > SOON_DAYS) return null;
  return [plan.days_left > 0 ? `Your ${plan.is_trial ? 'free trial' : 'plan'} ends in ${plural(plan.days_left, 'day')}.` : `${ended}. The AI stops in a few days.`, '/settings?tab=plan', 'See my plan'];
}

/** At the top of every page. */
export default function ShopNotice() {
  const { user, business } = useAuth();
  const [text, to, action] = (business && noticeFor(business)) || [];
  if (!text) return null;
  const canAct = to && user?.role !== 'helper'; // only the owner can change it
  return (
    <div className="bz-notice" role="status">
      <div className="bz-notice-text"><AlertIcon size={16} /><span>{text}</span></div>
      {canAct && (to.startsWith('mailto:') ? <a href={to} className="bz-link">{action}</a> : <Link href={to} className="bz-link">{action} <ArrowRightIcon size={15} /></Link>)}
    </div>
  );
}
