import { useState } from 'react';
import { Field, ListState } from '@/components/ui/parts';
import api from '@/lib/api';
import { plural } from '@/lib/format';
import { money } from '@/lib/orders';
import useLoad from '@/lib/useLoad';

const MONTHS = [1, 3, 6, 12];
const STATUS = { waiting: ['We are checking it', 'warning'], confirmed: ['Received', 'success'], refused: ['Not found', 'danger'] };
const day = (date) => new Date(date).toLocaleDateString('en-GB', { timeZone: 'Africa/Addis_Ababa', dateStyle: 'medium' });

function Pay({ billing, onSent }) {
  const [form, setForm] = useState({ months: 1, reference: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/billing', form);
      await onSent();
    } catch (err) {
      setError(err.response?.data?.error || 'This could not be sent. Please try again.');
    }
    setBusy(false);
  };
  return (
    <form className="bz-card bz-stack" onSubmit={submit}>
      <h2 className="bz-card-title">Pay</h2>
      <Field label="For how long">
        <select className="bz-select" value={form.months} onChange={(e) => setForm((f) => ({ ...f, months: Number(e.target.value) }))}>
          {MONTHS.map((n) => <option key={n} value={n}>{plural(n, 'month')}: {money(n * billing.price, 'ETB')}</option>)}
        </select>
      </Field>
      <div>
        <div className="bz-label">1. Send {money(form.months * billing.price, 'ETB')} to</div>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontWeight: 500 }}>{billing.payment_info}</p>
      </div>
      <Field label="2. Write the number of your payment here">
        <input className="bz-input" required maxLength={200} value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} placeholder="e.g. CFT8K2M1QX" autoComplete="off" />
      </Field>
      {error && <div className="bz-error-box" role="alert">{error}</div>}
      <div className="bz-row--end"><button type="submit" className="bz-btn bz-btn--primary" disabled={busy}>{busy ? 'Sending…' : 'I have paid'}</button></div>
    </form>
  );
}

/** Until when the shop has paid, and how to go on. */
export default function PlanTab() {
  const { data, loading, reload } = useLoad('/billing');
  if (!data) return <ListState loading={loading} onRetry={reload} />;
  const { plan, billing, payments } = data;
  const ended = plan.days_left !== null && plan.days_left <= 0;
  const waits = payments.some((p) => p.status === 'waiting');
  return (
    <div className="bz-stack" style={{ maxWidth: 560 }}>
      <div className="bz-card">
        <h2 className="bz-card-title">{plan.is_trial || !plan.until ? 'Free trial' : 'Your plan'}</h2>
        <p className="bz-text-secondary" style={{ marginTop: 4 }}>
          {plan.until ? `${ended ? 'Ended on' : 'Until'} ${day(plan.until)}.` : 'You can use everything.'}{billing && ` Then ${money(billing.price, 'ETB')} a month.`}
        </p>
      </div>
      {waits && <div className="bz-alert bz-alert--info" role="status">Thank you! We are checking your payment. Your plan goes on as soon as we find it.</div>}
      {billing && !waits && <Pay billing={billing} onSent={reload} />}
      {payments.length > 0 && (
        <section className="bz-card">
          <h2 className="bz-card-title" style={{ marginBottom: 8 }}>Payments</h2>
          {payments.map((p) => (
            <div key={p.id} className="bz-row--between" style={{ padding: '8px 0' }}>
              <span>{money(p.amount, 'ETB')} <span className="bz-text-sm bz-text-secondary">{day(p.created_at)}</span></span>
              <span className={`bz-badge bz-badge--${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
