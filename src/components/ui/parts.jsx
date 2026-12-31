import { cloneElement, useEffect, useId, useRef, useState } from 'react';
import { CHANNELS, channelLabel, initials } from '@/lib/format';
import { CheckIcon, CopyIcon, SearchIcon, XIcon } from '../icons/Icons';

export const Avatar = ({ name, small }) => (
  <span className={`bz-avatar${small ? ' bz-avatar--sm' : ''}`} aria-hidden="true">{initials(name)}</span>
);

export const Channel = ({ channel }) => (
  <span className="bz-channel" style={{ '--channel': CHANNELS[channel]?.color }}>{channelLabel(channel)}</span>
);

/** A label tied to the one input inside it. */
export function Field({ label, required, children }) {
  const id = useId();
  return (
    <div className="bz-form-group">
      <label className="bz-label" htmlFor={id}>{label}{required && <span className="bz-required"> *</span>}</label>
      {cloneElement(children, { id })}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="bz-search">
      <SearchIcon size={15} />
      <input className="bz-input" type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}

/** One choice out of a few. `options` is a list of [value, label]. */
export function Chips({ options, value, onChange, label }) {
  return (
    <div className="bz-chips" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" className={`bz-chip${id === value ? ' active' : ''}`} aria-pressed={id === value} onClick={() => onChange(id)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ text, label = 'Copy', className = 'bz-btn bz-btn--secondary bz-btn--sm' }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this:', text); // browsers block copying on pages without https
    }
  };
  return (
    <button type="button" className={className} onClick={copy}>
      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />} {copied ? 'Copied' : label}
    </button>
  );
}

/**
 * Mount it to open it. Escape and the close button call `onClose`. So does a
 * click outside, until something was typed: on a phone that happens by accident.
 */
export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  const typed = useRef(false);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector('input, select, textarea')?.focus();
    return () => {
      dialog.close();
      // The dialog has left the page by now, so the browser does not do this by itself
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="bz-modal"
      aria-labelledby={titleId}
      onInput={() => { typed.current = true; }}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // Browsers close it by themselves when Escape or Back is pressed twice in a row.
      // It has to stay as long as it is mounted.
      onClose={() => { if (ref.current && !ref.current.open) ref.current.showModal(); }}
      onMouseDown={(e) => {
        if (typed.current) return;
        const box = ref.current.getBoundingClientRect();
        const outside = e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
        if (e.target === ref.current && outside) onClose();
      }}
    >
      <div className="bz-modal-header">
        <div className="bz-modal-title" id={titleId}>{title}</div>
        <button type="button" className="bz-btn bz-btn--ghost bz-btn--icon-sm" aria-label="Close" onClick={onClose}><XIcon size={18} /></button>
      </div>
      {children}
    </dialog>
  );
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="bz-empty">
      {Icon && <div className="bz-empty-icon"><Icon size={22} /></div>}
      <div className="bz-empty-title">{title}</div>
      {children && <div className="bz-empty-desc">{children}</div>}
    </div>
  );
}

/** What a list shows instead of its rows while loading or after a failure. */
export function ListState({ loading, onRetry }) {
  if (loading) return <div className="bz-empty"><div className="bz-spinner bz-spinner--lg" /></div>;
  return (
    <div className="bz-empty">
      <div className="bz-empty-title">This could not be loaded</div>
      <button type="button" className="bz-btn bz-btn--secondary bz-btn--sm" onClick={onRetry}>Try again</button>
    </div>
  );
}

const SEGMENTS = 28;

/** Today's AI spending against the daily limit. */
export function BudgetMeter({ budget }) {
  const { used_usd: used, limit_usd: limit } = budget;
  const share = limit > 0 ? Math.min(used / limit, 1) : 1;
  const filled = used > 0 || limit <= 0 ? Math.max(1, Math.round(share * SEGMENTS)) : 0;
  return (
    <>
      <div>
        <span className="bz-meter-value">{used > 0 && used < 0.01 ? '<$0.01' : `$${used.toFixed(2)}`}</span>
        <span className="bz-text-secondary bz-text-sm">{Math.round(share * 100)}% used today</span>
      </div>
      <div className={`bz-meter${share >= 0.8 ? ' bz-meter--high' : ''}`} role="meter" aria-label="AI budget used today" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}>
        {Array.from({ length: SEGMENTS }, (_, i) => <i key={i} className={i < filled ? 'on' : ''} />)}
      </div>
      <div className="bz-meter-note">Daily limit: <strong style={{ color: 'var(--text-primary)', fontWeight: 600 }}>${limit.toFixed(2)}</strong></div>
    </>
  );
}
