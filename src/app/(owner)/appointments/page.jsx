'use client';

import { useState } from 'react';
import Layout from '@/components/layout/Layout';
import { Avatar, Chips, Empty, Field, ListState, Modal } from '@/components/ui/parts';
import api from '@/lib/api';
import { dayLabel, localDate } from '@/lib/format';
import useLoad from '@/lib/useLoad';
import usePolling from '@/lib/usePolling';
import { CalendarIcon, PlusIcon, EditIcon, TrashIcon } from '@/components/icons/Icons';

const STATUS_BADGE = { pending: 'warning', confirmed: 'success', completed: 'info', cancelled: 'muted' };
const STATUS_LABEL = { pending: 'Pending', confirmed: 'Confirmed', completed: 'Completed', cancelled: 'Cancelled' };

function AppointmentModal({ appt, onClose, onSaved }) {
  const editing = !!appt?.id;
  const [form, setForm] = useState({
    customer_name: appt?.customer_name || '',
    customer_phone: appt?.customer_phone || '',
    service: appt?.service || '',
    date: appt?.date || '',
    start_time: appt?.start_time?.slice(0, 5) || '',
    notes: appt?.notes || '',
    status: appt?.status || 'pending',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handle = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.customer_name.trim() || !form.date || !form.start_time) {
      setError('Name, date, and time are required');
      return;
    }
    setLoading(true);
    try {
      const { data } = editing ? await api.put(`/appointments/${appt.id}`, { ...form, seen_status: appt.status }) : await api.post('/appointments', form);
      onSaved(data.data.warning);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save appointment');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal title={editing ? 'Edit appointment' : 'New appointment'} onClose={onClose}>
        {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
        <form onSubmit={submit}>
          <div className="bz-modal-body">
            <div className="bz-grid-2">
              <Field label="Customer name" required>
                <input className="bz-input" value={form.customer_name} onChange={e => handle('customer_name', e.target.value)} placeholder="Abebe Girma" />
              </Field>
              <Field label="Phone">
                <input className="bz-input" value={form.customer_phone} onChange={e => handle('customer_phone', e.target.value)} placeholder="+251 9XX XXX XXX" />
              </Field>
            </div>
            <Field label="Service / Purpose">
              <input className="bz-input" value={form.service} onChange={e => handle('service', e.target.value)} placeholder="e.g. Coffee tasting, consultation" />
            </Field>
            <div className="bz-grid-2">
              <Field label="Date" required>
                <input className="bz-input" type="date" value={form.date} onChange={e => handle('date', e.target.value)} />
              </Field>
              <Field label="Time" required>
                <input className="bz-input" type="time" value={form.start_time} onChange={e => handle('start_time', e.target.value)} />
              </Field>
            </div>
            {editing && (
              <Field label="Status">
                <select className="bz-select" value={form.status} onChange={e => handle('status', e.target.value)}>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </Field>
            )}
            <Field label="Notes">
              <textarea className="bz-textarea" rows={2} value={form.notes} onChange={e => handle('notes', e.target.value)} placeholder="Any additional details…" />
            </Field>
          </div>
          {editing && appt.conversation_id && <p className="bz-text-sm bz-text-secondary" style={{ marginTop: 12 }}>The customer gets a message when you confirm, cancel or move it.</p>}
          <div className="bz-modal-footer">
            <button type="button" className="bz-btn bz-btn--ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="bz-btn bz-btn--primary" disabled={loading}>
              {loading ? <span className="bz-spinner" /> : null}
              {loading ? 'Saving…' : editing ? 'Save changes' : 'Book appointment'}
            </button>
          </div>
        </form>
    </Modal>
  );
}

/** Sorted by day: [["2026-12-27", [appointment, …]], …] */
function groupByDay(appointments, newestFirst) {
  const days = new Map();
  for (const a of appointments) days.set(a.date, [...(days.get(a.date) || []), a]);
  const byTime = (a, b) => (a.start_time || '').localeCompare(b.start_time || '');
  return [...days].map(([date, list]) => [date, list.sort(byTime)])
    .sort(([a], [b]) => a.localeCompare(b) * (newestFirst ? -1 : 1));
}

export default function AppointmentsPage() {
  const { data, loading, reload, setData } = useLoad('/appointments');
  usePolling(reload, 15000); // it can be confirmed in Telegram meanwhile
  const [modal, setModal] = useState(null);
  const [show, setShow] = useState('upcoming');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(null);
  const appointments = data || [];
  const today = localDate();

  const confirm = async (appt) => {
    setError('');
    setConfirming(appt.id);
    try {
      const { data: { data: saved } } = await api.put(`/appointments/${appt.id}`, { status: 'confirmed', seen_status: appt.status });
      setData(as => as.map(a => (a.id === appt.id ? { ...a, status: saved.status } : a)));
      setError(saved.warning || '');
    } catch (err) {
      setError(err.response?.data?.error || 'The appointment could not be confirmed. Please try again.');
      reload();
    }
    setConfirming(null);
  };

  const handleDelete = async (appt) => {
    if (!window.confirm(`Delete the appointment with ${appt.customer_name || 'this customer'}? This cannot be undone. To keep a record, edit it and set the status to Cancelled.`)) return;
    setError('');
    try {
      await api.delete(`/appointments/${appt.id}`);
      setData(as => as.filter(a => a.id !== appt.id));
    } catch {
      setError('The appointment could not be deleted. Please try again.');
    }
  };

  const matches = {
    upcoming: a => a.date >= today && ['pending', 'confirmed'].includes(a.status),
    pending: a => a.status === 'pending',
    past: a => a.date < today || a.status === 'completed',
    cancelled: a => a.status === 'cancelled',
    all: () => true,
  };
  const count = (id) => appointments.filter(matches[id]).length;
  const filters = [['upcoming', 'Upcoming'], ['pending', 'Pending'], ['past', 'Past'], ['cancelled', 'Cancelled'], ['all', 'All']]
    .map(([id, label]) => [id, `${label} · ${count(id)}`]);
  const days = groupByDay(appointments.filter(matches[show]), show === 'past' || show === 'all');

  return (
    <Layout
      title="Appointments"
      actions={
        <button type="button" className="bz-btn bz-btn--primary" onClick={() => setModal('new')} aria-label="Book appointment">
          <PlusIcon size={15} /> <span className="bz-hide-phone">Book appointment</span>
        </button>
      }
    >
      <div className="bz-toolbar">
        <Chips options={filters} value={show} onChange={setShow} label="Show" />
      </div>
      {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      {!data ? <ListState loading={loading} onRetry={reload} /> : days.length === 0 ? (
        <div className="bz-card">
          <Empty icon={CalendarIcon} title={appointments.length === 0 ? 'No appointments yet' : show === 'upcoming' ? 'Nothing coming up' : 'No appointments here'}>
            Customers can book through your shop page, or you can add a booking yourself.
          </Empty>
        </div>
      ) : (
        <div className="bz-table-wrap">
          <table className="bz-table">
            <thead>
              <tr><th style={{ width: 90 }}>Time</th><th>Customer</th><th>Service</th><th>Status</th><th><span className="bz-sr-only">Actions</span></th></tr>
            </thead>
            {days.map(([date, list]) => {
              const [relative, full] = dayLabel(date);
              return (
                <tbody key={date}>
                  <tr className="bz-group-row"><th colSpan={5} scope="rowgroup">{relative && <strong>{relative}</strong>}{relative ? full : <strong>{full}</strong>}</th></tr>
                  {list.map(appt => (
                    <tr key={appt.id}>
                      <td className="bz-num" style={{ fontWeight: 600 }}>{appt.start_time?.slice(0, 5) || '—'}</td>
                      <td className="bz-cell-main">
                        <div className="bz-person">
                          <Avatar name={appt.customer_name} small />
                          <div>
                            <div>{appt.customer_name || 'Customer'}</div>
                            {appt.customer_phone && <a className="bz-num bz-text-sm bz-text-secondary" href={`tel:${appt.customer_phone.replace(/\s/g, '')}`} style={{ fontWeight: 400 }}>{appt.customer_phone}</a>}
                          </div>
                        </div>
                      </td>
                      <td className={`bz-text-secondary ${appt.service ? 'bz-cell-wide' : 'bz-cell-blank'}`}>{appt.service || '—'}</td>
                      <td><span className={`bz-badge bz-badge--${STATUS_BADGE[appt.status] || 'muted'}`}>{STATUS_LABEL[appt.status] || appt.status}</span></td>
                      <td className="bz-cell-actions">
                        {appt.status === 'pending' && appt.date >= today && <button type="button" className="bz-btn bz-btn--primary bz-btn--sm" aria-label={`Confirm appointment with ${appt.customer_name}`} disabled={confirming === appt.id} onClick={() => confirm(appt)}>Confirm</button>}
                        <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label={`Edit appointment with ${appt.customer_name}`} title="Edit" onClick={() => setModal(appt)}><EditIcon size={15} /></button>
                        <button type="button" className="bz-btn bz-btn--ghost bz-btn--delete bz-btn--icon-sm" aria-label={`Delete appointment with ${appt.customer_name}`} title="Delete" onClick={() => handleDelete(appt)}><TrashIcon size={15} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      {modal && (
        <AppointmentModal
          appt={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={(warning) => { setModal(null); setError(warning || ''); reload(); }}
        />
      )}
    </Layout>
  );
}
