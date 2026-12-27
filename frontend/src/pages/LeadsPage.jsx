import React, { useEffect, useState, useCallback } from 'react';
import Layout from '../components/layout/Layout';
import api from '../lib/api';
import { UsersIcon, PlusIcon, SparklesIcon, CopyIcon } from '../components/icons/Icons';

const STATUS_OPTIONS = ['new', 'contacted', 'qualified', 'converted', 'lost'];
const STATUS_BADGE = {
  new: 'warning',
  contacted: 'info',
  qualified: 'accent',
  converted: 'success',
  lost: 'muted',
};
const STATUS_LABEL = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  converted: 'Converted',
  lost: 'Lost',
};

function FollowUpModal({ lead, onClose }) {
  const [msg, setMsg] = useState('');
  const [tone, setTone] = useState('professional');
  const [lang, setLang] = useState('en');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/ai/follow-up', { lead_id: lead.id, tone, language: lang });
      if (data.success) setMsg(data.data.message);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not generate a message. Please try again.');
    }
    setLoading(false);
  };

  const copy = () => {
    navigator.clipboard.writeText(msg);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bz-modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bz-modal">
        <div className="bz-modal-header">
          <div className="bz-modal-title">AI Follow-up for {lead.name}</div>
          <button className="bz-modal-close" onClick={onClose}>×</button>
        </div>

        <div className="bz-modal-body">
          <div className="bz-grid-2">
            <div className="bz-form-group">
              <label className="bz-label">Tone</label>
              <select className="bz-select" value={tone} onChange={e => setTone(e.target.value)}>
                <option value="professional">Professional</option>
                <option value="friendly">Friendly</option>
                <option value="special_offer">Special Offer</option>
              </select>
            </div>
            <div className="bz-form-group">
              <label className="bz-label">Language</label>
              <select className="bz-select" value={lang} onChange={e => setLang(e.target.value)}>
                <option value="en">English</option>
                <option value="am">Amharic (አማርኛ)</option>
              </select>
            </div>
          </div>

          <button className="bz-btn bz-btn--primary bz-btn--full" onClick={generate} disabled={loading}>
            {loading ? <span className="bz-spinner" /> : <SparklesIcon size={14} />}
            {loading ? 'Generating…' : 'Generate message'}
          </button>

          {error && <div className="bz-error-box">⚠ {error}</div>}

          {msg && (
            <div>
              <div className="bz-label" style={{ marginBottom: 8 }}>Generated message</div>
              <textarea
                className="bz-textarea"
                rows={6}
                value={msg}
                onChange={e => setMsg(e.target.value)}
                style={{ fontFamily: 'var(--font-ethiopic)', lineHeight: 1.8 }}
              />
              <div className="bz-row--end" style={{ marginTop: 8 }}>
                <button className="bz-btn bz-btn--secondary bz-btn--sm" onClick={copy}>
                  <CopyIcon size={13} />
                  {copied ? 'Copied!' : 'Copy'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function LeadsPage() {
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('all');
  const [followUp, setFollowUp] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get('/leads');
      if (data.success) setLeads(data.data?.leads || data.data || []);
    } catch {}
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (leadId, status) => {
    try {
      await api.put(`/leads/${leadId}`, { status });
      setLeads(ls => ls.map(l => l.id === leadId ? { ...l, status } : l));
    } catch {}
  };

  const filtered = filterStatus === 'all' ? leads : leads.filter(l => l.status === filterStatus);

  const counts = STATUS_OPTIONS.reduce((acc, s) => {
    acc[s] = leads.filter(l => l.status === s).length;
    return acc;
  }, {});

  return (
    <Layout title="Leads" subtitle="Pipeline">
      {/* Status filter pills */}
      <div className="bz-row" style={{ gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
        <button
          className={`bz-btn bz-btn--sm ${filterStatus === 'all' ? 'bz-btn--primary' : 'bz-btn--secondary'}`}
          onClick={() => setFilterStatus('all')}
        >
          All · {leads.length}
        </button>
        {STATUS_OPTIONS.map(s => (
          <button
            key={s}
            className={`bz-btn bz-btn--sm ${filterStatus === s ? 'bz-btn--primary' : 'bz-btn--secondary'}`}
            onClick={() => setFilterStatus(s)}
          >
            {STATUS_LABEL[s]} · {counts[s]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="bz-empty"><div className="bz-spinner bz-spinner--lg" /></div>
      ) : filtered.length === 0 ? (
        <div className="bz-card">
          <div className="bz-empty">
            <div className="bz-empty-icon"><UsersIcon size={24} /></div>
            <div className="bz-empty-title">{filterStatus === 'all' ? 'No leads yet' : `No ${STATUS_LABEL[filterStatus]} leads`}</div>
            <div className="bz-empty-desc">Leads are captured automatically from your public chatbot page.</div>
          </div>
        </div>
      ) : (
        <div className="bz-card bz-card--flush">
          <div className="bz-table-wrap">
            <table className="bz-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Contact</th>
                  <th>Interest</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(lead => (
                  <tr key={lead.id}>
                    <td>
                      <div className="bz-lead-name">{lead.name || 'Unknown'}</div>
                    </td>
                    <td>
                      <div className="bz-lead-contact">{lead.phone || lead.email || '—'}</div>
                    </td>
                    <td>
                      <span className="bz-text-secondary bz-text-sm">
                        {lead.interest ? (lead.interest.length > 40 ? lead.interest.slice(0, 40) + '…' : lead.interest) : '—'}
                      </span>
                    </td>
                    <td>
                      <span className="bz-badge bz-badge--muted">{lead.source || 'web'}</span>
                    </td>
                    <td>
                      <select
                        className="bz-select"
                        style={{ padding: '4px 28px 4px 8px', fontSize: 12, minWidth: 120 }}
                        value={lead.status}
                        onChange={e => updateStatus(lead.id, e.target.value)}
                      >
                        {STATUS_OPTIONS.map(s => (
                          <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="bz-text-muted bz-text-xs">
                      {lead.created_at ? new Date(lead.created_at).toLocaleDateString() : '—'}
                    </td>
                    <td>
                      <button
                        className="bz-btn bz-btn--ghost bz-btn--sm"
                        onClick={() => setFollowUp(lead)}
                        title="AI Follow-up"
                      >
                        <SparklesIcon size={13} /> Follow-up
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {followUp && <FollowUpModal lead={followUp} onClose={() => setFollowUp(null)} />}
    </Layout>
  );
}
