'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import useHydrated from '@/lib/useHydrated';
import LightFountain from './LightFountain';
import { ArrowLeftIcon, CheckIcon } from './icons/Icons';

/** Shared frame of the login and sign-up pages: the form, and a picture panel on wide screens. */
export default function AuthLayout({ title, subtitle, error, notice, footer, panelTitle, panelText, panel, children }) {
  return (
    <div className="lp au">
      <main className="au-main">
        <header className="au-top">
          <Link href="/" className="lp-logo"><img className="lp-logo-mark" src="/icon.svg" alt="" width="32" height="32" />Sellumi.ai</Link>
          <Link href="/" className="au-back"><ArrowLeftIcon size={15} />Home</Link>
        </header>
        <div className="au-body">
          <h1>{title}</h1>
          <p className="au-sub">{subtitle}</p>
          {notice}
          <div role="alert">{error && <div className="au-error">{error}</div>}</div>
          {children}
          <p className="au-foot">{footer}</p>
        </div>
      </main>
      <aside className="au-side">
        <div className="lp-curtain" />
        <div className="au-side-text">
          <h2>{panelTitle}</h2>
          <p>{panelText}</p>
        </div>
        <LightFountain />
        <div className="au-panel">{panel}</div>
      </aside>
    </div>
  );
}

export const AuthNotice = ({ children }) => <div className="au-notice" role="status"><CheckIcon size={17} />{children}</div>;

const RESET_STEPS = [
  ['Enter your email', 'The one you signed up with'],
  ['Open the link', 'It works once, for one hour'],
  ['Choose a new password', 'Then sign in again'],
];

/** The preview panel of the password reset pages. */
export function ResetSteps({ current }) {
  return (
    <ol className="au-steps">
      {RESET_STEPS.map(([title, text], i) => (
        <li key={title} className={i + 1 === current ? 'now' : ''}>
          <span>{i + 1 < current ? <CheckIcon size={17} /> : i + 1}</span><div><b>{title}</b><small>{text}</small></div>
        </li>
      ))}
    </ol>
  );
}

export function AuthField({ label, hint, type = 'text', ...input }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const isPassword = type === 'password';
  const box = useRef(null);

  // Browsers fill in saved details, and quick people type, before the page has
  // come to life. Without this, those would look filled in but count as empty.
  const start = useRef(input);
  useEffect(() => {
    if (box.current.value !== start.current.value) start.current.onChange?.({ target: box.current });
  }, []);

  return (
    <div className="au-field">
      <label htmlFor={id}>{label}</label>
      <div className="au-input">
        <input ref={box} id={id} type={isPassword && visible ? 'text' : type} aria-describedby={hint ? `${id}-hint` : undefined} required {...input} />
        {isPassword && (
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(v => !v)}>
            {visible ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

export function AuthSubmit({ loading, loadingText, children }) {
  const ready = useHydrated(); // earlier, the browser itself would send the form, password included, as part of the address
  return (
    <button type="submit" className="lp-btn lp-btn--blue au-submit" disabled={loading || !ready} aria-busy={loading}>
      {loading && <span className="au-spinner" />}
      {loading ? loadingText : children}
    </button>
  );
}
