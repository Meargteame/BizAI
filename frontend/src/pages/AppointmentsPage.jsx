import React, { useEffect, useState, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { CalendarIcon, PlusIcon, EditIcon, TrashIcon } from '../components/icons/Icons';

const STATUS_BADGE = { pending: 'warning', confirmed: 'info', completed: 'success', cancelled: 'muted' };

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
      if (editing) {
        await api.put(`/appointments/${appt.id}`, form);
      } else {
        await api.post('/appointments', form);
      }
      onSaved();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save appointment');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bz-modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bz-modal">
        <div className="bz-modal-header">
          <div className="bz-modal-title">{editing ? 'Edit Appointment' : 'New Appointment'}</div>
          <button className="bz-modal-close" onClick={onClose}>×</button>
        </div>
        {error && <div className="bz-error-box" style={{ marginBottom: 16 }}>⚠ {error}</div>}
        <form onSubmit={submit}>
          <div className="bz-modal-body">
            <div className="bz-grid-2">
              <div className="bz-form-group">
                <label className="bz-label">Customer name <span className="bz-required">*</span></label>
                <input className="bz-input" value={form.customer_name} onChange={e => handle('customer_name', e.target.value)} placeholder="Abebe Girma" autoFocus />
              </div>
              <div className="bz-form-group">
                <label className="bz-label">Phone</label>
                <input className="bz-input" value={form.customer_phone} onChange={e => handle('customer_phone', e.target.value)} placeholder="+251 9XX XXX XXX" />
              </div>
            </div>
            <div className="bz-form-group">
              <label className="bz-label">Service / Purpose</label>
              <input className="bz-input" value={form.service} onChange={e => handle('service', e.target.value)} placeholder="e.g. Coffee tasting, consultation" />
            </div>
            <div className="bz-grid-2">
              <div className="bz-form-group">
                <label className="bz-label">Date <span className="bz-required">*</span></label>
                <input className="bz-input" type="date" value={form.date} onChange={e => handle('date', e.target.value)} />
              </div>
              <div className="bz-form-group">
                <label className="bz-label">Time <span className="bz-required">*</span></label>
                <input className="bz-input" type="time" value={form.start_time} onChange={e => handle('start_time', e.target.value)} />
              </div>
            </div>
            {editing && (
              <div className="bz-form-group">
                <label className="bz-label">Status</label>
                <select className="bz-select" value={form.status} onChange={e => handle('status', e.target.value)}>
                  <option value="pending">Pending</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            )}
            <div className="bz-form-group">
              <label className="bz-label">Notes</label>
              <textarea className="bz-textarea" rows={2} value={form.notes} onChange={e => handle('notes', e.target.value)} placeholder="Any additional details…" />
            </div>
          </div>
          <div className="bz-modal-footer">
            <button type="button" className="bz-btn bz-btn--ghost" onClick={onClose}>Cancel</button>
            <button type="submit" className="bz-btn bz-btn--primary" disabled={loading}>
              {loading ? <span className="bz-spinner" /> : null}
              {loading ? 'Saving…' : editing ? 'Save changes' : 'Book appointment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [filterStatus, setFilterStatus] = useState('all');

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/appointments');
      if (data.success) setAppointments(data.data?.appointments || data.data || []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id) => {
    if (!window.confirm('Cancel this appointment?')) return;
    try {
      await api.delete(`/appointments/${id}`);
      setAppointments(as => as.filter(a => a.id !== id));
    } catch {}
  };

  const filtered = filterStatus === 'all' ? appointments : appointments.filter(a => a.status === filterStatus);

  const upcoming = appointments.filter(a => a.date >= new Date().toISOString().split('T')[0] && a.status !== 'cancelled');

  return (
    <Layout
      title="Appointments"
      subtitle={`${upcoming.length} upcoming`}
      actions={
        <button className="bz-btn bz-btn--primary bz-btn--sm" onClick={() => setModal('new')}>
          <PlusIcon size={14} /> Book appointment
        </button>
      }
    >
      {/* Filter */}
      <div className="bz-row" style={{ gap: 6, marginBottom: 20 }}>
        {['all', 'pending', 'confirmed', 'completed', 'cancelled'].map(s => (
          <button
            key={s}
            className={`bz-btn bz-btn--sm ${filterStatus === s ? 'bz-btn--primary' : 'bz-btn--secondary'}`}
            onClick={() => setFilterStatus(s)}
            style={{ textTransform: 'capitalize' }}
          >
            {s === 'all' ? `All · ${appointments.length}` : s}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bz-empty"><div className="bz-spinner bz-spinner--lg" /></div>
      ) : filtered.length === 0 ? (
        <div className="bz-card">
          <div className="bz-empty">
            <div className="bz-empty-icon"><CalendarIcon size={24} /></div>
            <div className="bz-empty-title">No appointments{filterStatus !== 'all' ? ` (${filterStatus})` : ''}</div>
            <div className="bz-empty-desc">Appointments booked through the public chatbot appear here automatically.</div>
            <button className="bz-btn bz-btn--primary bz-btn--sm" onClick={() => setModal('new')} style={{ marginTop: 8 }}>
              <PlusIcon size={14} /> Book manually
            </button>
          </div>
        </div>
      ) : (
        <div className="bz-card bz-card--flush">
          <div className="bz-table-wrap">
            <table className="bz-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Date & Time</th>
                  <th>Status</th>
                  <th style={{ width: 80 }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered
                  .sort((a, b) => a.date < b.date ? 1 : -1)
                  .map(appt => (
                    <tr key={appt.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{appt.customer_name}</div>
                        {appt.customer_phone && <div className="bz-text-xs bz-text-muted">{appt.customer_phone}</div>}
                      </td>
                      <td>{appt.service || <span className="bz-text-muted">—</span>}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{appt.date}</div>
                        <div className="bz-text-xs bz-text-muted">{appt.start_time?.slice(0, 5)}</div>
                      </td>
                      <td>
                        <span className={`bz-badge bz-badge--${STATUS_BADGE[appt.status] || 'muted'}`} style={{ textTransform: 'capitalize' }}>
                          {appt.status}
                        </span>
                      </td>
                      <td>
                        <div className="bz-row" style={{ gap: 4 }}>
                          <button className="bz-btn bz-btn--ghost bz-btn--icon-sm" onClick={() => setModal(appt)}><EditIcon size={14} /></button>
                          <button className="bz-btn bz-btn--ghost bz-btn--icon-sm" style={{ color: 'var(--danger)' }} onClick={() => handleDelete(appt.id)}><TrashIcon size={14} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {modal && (
        <AppointmentModal
          appt={modal === 'new' ? null : modal}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </Layout>
  );
}
