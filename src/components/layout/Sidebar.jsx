import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useNewOrders, useWaiting } from '@/lib/useWaiting';
import { Avatar } from '../ui/parts';
import {
  BriefcaseIcon, CartIcon, HelpIcon, HomeIcon, SparklesIcon, MessagesIcon, CalendarIcon, SettingsIcon, PackageIcon,
  UsersIcon, ZapIcon, LogOutIcon, ArrowRightIcon, ChevronsUpDownIcon,
} from '../icons/Icons';

const SECTIONS = [
  ['Main menu', [
    { to: '/dashboard', icon: HomeIcon, label: 'Dashboard' },
    { to: '/conversations', icon: MessagesIcon, label: 'Conversations', counted: 'waiting for a reply' },
    { to: '/orders', icon: CartIcon, label: 'Orders', counted: 'to confirm' },
    { to: '/leads', icon: UsersIcon, label: 'Leads' },
    { to: '/appointments', icon: CalendarIcon, label: 'Appointments' },
    { to: '/products', icon: PackageIcon, label: 'Products' },
    { to: '/ai', icon: SparklesIcon, label: 'AI Co-Pilot' },
  ]],
  ['Setup', [
    { to: '/integrations', icon: ZapIcon, label: 'Integrations', only: 'owner' },
    { to: '/settings', icon: SettingsIcon, label: 'Settings' },
    { to: '/help', icon: HelpIcon, label: 'Help' },
    { to: '/admin', icon: BriefcaseIcon, label: 'All shops', only: 'admin' },
  ]],
];

function Account({ onNavigate }) {
  const { user, business, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => (e.type === 'keydown' ? e.key === 'Escape' : !box.current.contains(e.target)) && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="bz-account" ref={box}>
      <button type="button" className="bz-account-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <Avatar name={business?.name} />
        <div className="bz-account-text">
          <div className="bz-account-name bz-truncate">{business?.name}</div>
          <div className="bz-account-user bz-truncate">{user?.name}</div>
        </div>
        <ChevronsUpDownIcon size={15} />
      </button>
      {open && (
        <div className="bz-account-menu">
          <Link href="/settings" className="bz-nav-item" onClick={() => { setOpen(false); onNavigate?.(); }}><SettingsIcon size={16} /> {user?.role === 'helper' ? 'My account' : 'Business profile'}</Link>
          <button type="button" className="bz-nav-item" onClick={logout}><LogOutIcon size={16} /> Log out</button>
        </div>
      )}
    </div>
  );
}

export default function Sidebar({ open = false, onNavigate }) {
  const counts = { '/conversations': useWaiting(), '/orders': useNewOrders() };
  const pathname = usePathname();
  const { user } = useAuth();
  const may = { owner: user?.role !== 'helper', admin: !!user?.is_admin };

  return (
    <aside id="bz-sidebar" className={`bz-sidebar${open ? ' open' : ''}`}>
      <div className="bz-sidebar-logo">
        <img src="/icon.svg" alt="" width="30" height="30" />
        <span className="bz-sidebar-logo-name">Sellumi.ai</span>
      </div>

      <Account onNavigate={onNavigate} />

      <nav className="bz-sidebar-nav">
        {SECTIONS.map(([title, items]) => (
          <React.Fragment key={title}>
            <div className="bz-nav-section-title">{title}</div>
            {items.filter(({ only }) => !only || may[only]).map(({ to, icon: Icon, label, counted }) => (
              <Link
                key={to}
                href={to}
                onClick={onNavigate}
                className={`bz-nav-item${pathname === to ? ' active' : ''}`}
                aria-current={pathname === to ? 'page' : undefined}
              >
                <Icon size={16} />
                <span>{label}</span>
                {counted && counts[to] > 0 && <span className="bz-nav-count">{counts[to]}<span className="bz-sr-only"> {counted}</span></span>}
              </Link>
            ))}
          </React.Fragment>
        ))}
      </nav>

      {pathname !== '/ai' && (
        <div className="bz-sidebar-promo">
          <strong>Ask your Co-Pilot</strong>
          <p>Get answers about your business, or have it write a promotion.</p>
          <Link href="/ai" className="bz-btn bz-btn--secondary bz-btn--sm bz-btn--full" onClick={onNavigate}>Ask a question <ArrowRightIcon size={14} /></Link>
        </div>
      )}
    </aside>
  );
}
