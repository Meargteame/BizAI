import { useEffect, useState } from 'react';
import Link from 'next/link';
import { HomeIcon, LogOutIcon, MessagesIcon, PayoutsIcon, UsersIcon } from '@/components/icons/Icons';
import { useAuth } from '@/contexts/AuthContext';

const VIEWS = [
  ['shops', 'Shops', UsersIcon],
  ['payments', 'Payments', PayoutsIcon],
  ['messages', 'Messages', MessagesIcon],
];

/** The admin's own frame and menu, apart from the shop's. */
export default function AdminShell({ view, counts = {}, children }) {
  const { business, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const title = VIEWS.find(([id]) => id === view)[1];

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <div className="bz-app">
      <aside id="bz-sidebar" className={`bz-sidebar${open ? ' open' : ''}`}>
        <div className="bz-sidebar-logo">
          <img src="/icon.svg" alt="" width="30" height="30" />
          <span className="bz-sidebar-logo-name">Sellumi Admin</span>
        </div>
        <nav className="bz-sidebar-nav" aria-label="Admin">
          {VIEWS.map(([id, label, Icon]) => (
            <Link key={id} href={id === 'shops' ? '/admin' : `/admin?view=${id}`} onClick={() => setOpen(false)} className={`bz-nav-item${view === id ? ' active' : ''}`} aria-current={view === id ? 'page' : undefined}>
              <Icon size={16} />
              <span>{label}</span>
              {counts[id] > 0 && <span className="bz-nav-count">{counts[id]}<span className="bz-sr-only"> waiting</span></span>}
            </Link>
          ))}
        </nav>
        {business && <Link href="/dashboard" className="bz-nav-item"><HomeIcon size={16} /> My shop</Link>}
        <button type="button" className="bz-nav-item" onClick={logout}><LogOutIcon size={16} /> Log out</button>
      </aside>
      {open && <div className="bz-sidebar-backdrop" onClick={() => setOpen(false)} />}
      <main className="bz-main">
        <div className="bz-topbar">
          <div className="bz-topbar-left">
            <button type="button" className="bz-menu-btn" aria-label="Menu" aria-expanded={open} aria-controls="bz-sidebar" onClick={() => setOpen((o) => !o)}>
              <span /><span /><span />
            </button>
            <h1 className="bz-topbar-title">{title}</h1>
          </div>
        </div>
        <div className="bz-content">{children}</div>
      </main>
    </div>
  );
}
