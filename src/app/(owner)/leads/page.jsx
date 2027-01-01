'use client';

import { useState } from 'react';
import Link from 'next/link';
import useQuery from '@/lib/useQuery';
import Layout from '@/components/layout/Layout';
import { Avatar, Channel, Chips, CopyButton, Empty, Field, ListState, Modal, SearchBox } from '@/components/ui/parts';
import api from '@/lib/api';
import { shortTime } from '@/lib/format';
import useLoad from '@/lib/useLoad';
import { UsersIcon, SparklesIcon } from '@/components/icons/Icons';

const STATUS_OPTIONS = ['new', 'contacted', 'qualified', 'converted', 'lost'];
const STATUS_LABEL = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  converted: 'Converted',
  lost: 'Lost',
};

function FollowUpModal({ lead, onClose }) {
  const [msg, setMsg] = useState('');
  const [unknownAmounts, setUnknownAmounts] = useState([]);
  const [tone, setTone] = useState('professional');
  const [lang, setLang] = useState('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const generate = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/ai/follow-up', { lead_id: lead.id, tone, language: lang });
      if (data.success) {
        setMsg(data.data.message);
        setUnknownAmounts(data.data.unknown_amounts || []);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Could not generate a message. Please try again.');
    }
    setLoading(false);
  };

  return (
    <Modal title={`Follow up with ${lead.name || 'this lead'}`} onClose={onClose}>
      <div className="bz-modal-body">
        <div className="bz-grid-2">
          <Field label="Tone">
            <select className="bz-select" value={tone} onChange={e => setTone(e.target.value)}>
              <option value="professional">Professional</option>
              <option value="friendly">Friendly</option>
              <option value="special_offer">Special Offer</option>
            </select>
          </Field>
          <Field label="Language">
            <select className="bz-select" value={lang} onChange={e => setLang(e.target.value)}>
              <option value="en">English</option>
              <option value="am">Amharic</option>
            </select>
          </Field>
        </div>

        <button type="button" className={`bz-btn bz-btn--full ${msg ? 'bz-btn--secondary' : 'bz-btn--primary'}`} onClick={generate} disabled={loading}>
          {loading ? <span className="bz-spinner" /> : <SparklesIcon size={14} />}
          {loading ? 'Writing…' : msg ? 'Write it again' : 'Write a message'}
        </button>

        {error && <div className="bz-error-box" role="alert">{error}</div>}

        {msg && (
          <>
            <Field label="Message">
              <textarea className="bz-textarea" rows={6} value={msg} onChange={e => setMsg(e.target.value)} style={{ lineHeight: 1.7 }} />
            </Field>
            {unknownAmounts.some(amount => msg.toLowerCase().includes(amount)) && (
              <div className="bz-error-box" role="alert">
                Check before you send it: {unknownAmounts.join(', ')} {unknownAmounts.length === 1 ? 'is' : 'are'} not in your price list.
              </div>
            )}
            <CopyButton text={msg} label="Copy message" className="bz-btn bz-btn--primary bz-btn--full" />
          </>
        )}
      </div>
    </Modal>
  );
}

export default function LeadsPage() {
  const { data, loading, reload, setData } = useLoad('/leads');
  const [params, change] = useQuery();
  const [search, setSearch] = useState('');
  const [followUp, setFollowUp] = useState(null);
  const [error, setError] = useState('');
  const status = params.get('status') || 'all';
  const leads = data || [];

  const updateStatus = async (lead, next) => {
    const set = (value) => setData(ls => ls.map(l => (l.id === lead.id ? { ...l, status: value } : l)));
    setError('');
    set(next);
    try {
      await api.put(`/leads/${lead.id}`, { status: next });
    } catch {
      set(lead.status);
      setError(`The status of ${lead.name || 'this lead'} could not be saved. Please try again.`);
    }
  };

  const filters = [['all', `All · ${leads.length}`], ...STATUS_OPTIONS.map(s => [s, `${STATUS_LABEL[s]} · ${leads.filter(l => l.status === s).length}`])];
  const word = search.trim().toLowerCase();
  const visible = leads
    .filter(l => status === 'all' || l.status === status)
    .filter(l => !word || [l.name, l.phone, l.email, l.interest].some(t => t?.toLowerCase().includes(word)));

  return (
    <Layout title="Leads" subtitle="People who may buy from you">
      <div className="bz-toolbar">
        <Chips options={filters} value={status} onChange={id => change({ status: id === 'all' ? null : id }, { replace: true })} label="Status" />
        <SearchBox value={search} onChange={setSearch} placeholder="Search leads" />
      </div>
      {error && <div className="bz-error-box" role="alert" style={{ marginBottom: 14 }}>{error}</div>}

      {!data ? <ListState loading={loading} onRetry={reload} /> : visible.length === 0 ? (
        <div className="bz-card">
          <Empty icon={UsersIcon} title={leads.length === 0 ? 'No leads yet' : 'No leads match'}>
            {leads.length === 0 ? 'When a customer leaves their contact details in a chat, they appear here.' : 'Try another status or search.'}
          </Empty>
        </div>
      ) : (
        <div className="bz-table-wrap">
          <table className="bz-table">
            <thead>
              <tr><th>Name</th><th>Contact</th><th>Interested in</th><th>From</th><th>Added</th><th>Status</th><th><span className="bz-sr-only">Actions</span></th></tr>
            </thead>
            <tbody>
              {visible.map(lead => {
                const contact = lead.phone || lead.email;
                return (
                  <tr key={lead.id}>
                    <td className="bz-cell-main"><div className="bz-person"><Avatar name={lead.name} small />{lead.name || 'Unknown'}</div></td>
                    <td className="bz-num bz-cell-wide">
                      {contact
                        ? <a href={lead.phone ? `tel:${lead.phone.replace(/\s/g, '')}` : `mailto:${lead.email}`}>{contact}</a>
                        : <span className="bz-text-muted">No contact details</span>}
                    </td>
                    <td className={`bz-text-secondary ${lead.interest ? 'bz-cell-wide' : 'bz-cell-blank'}`}><span className="bz-clip" title={lead.interest}>{lead.interest || '—'}</span></td>
                    <td className="bz-cell-main bz-text-secondary"><Channel channel={lead.source} /></td>
                    <td className="bz-num bz-text-secondary">{shortTime(lead.created_at)}</td>
                    <td>
                      <select
                        className={`bz-select bz-status-select bz-status-select--${lead.status}`}
                        aria-label={`Status of ${lead.name || 'lead'}`}
                        value={lead.status}
                        onChange={e => updateStatus(lead, e.target.value)}
                      >
                        {STATUS_OPTIONS.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                      </select>
                    </td>
                    <td className="bz-cell-actions">
                      {lead.conversation_id && <Link className="bz-btn bz-btn--ghost bz-btn--sm" href={`/conversations?chat=${lead.conversation_id}`}>Open chat</Link>}
                      <button type="button" className={`bz-btn bz-btn--sm ${lead.status === 'new' ? 'bz-btn--secondary' : 'bz-btn--ghost'}`} onClick={() => setFollowUp(lead)}>
                        <SparklesIcon size={13} /> Follow up
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {followUp && <FollowUpModal lead={followUp} onClose={() => setFollowUp(null)} />}
    </Layout>
  );
}
