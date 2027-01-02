import { useEffect, useState } from 'react';
import Link from 'next/link';
import ShopNotice from './ShopNotice';
import Sidebar from './Sidebar';
import Tour from './Tour';
import { useAuth } from '@/contexts/AuthContext';
import { plural } from '@/lib/format';
import { useWaiting, useWaitingPolling } from '@/lib/useWaiting';
import { BellIcon } from '../icons/Icons';

export default function Layout({ children, title, subtitle, actions }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const waiting = useWaiting();
  const { user } = useAuth();
  useWaitingPolling();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const bellLabel = waiting ? `${plural(waiting, 'customer')} waiting for a reply` : 'No customers are waiting for a reply';

  return (
    <div className="bz-app">
      <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
      {menuOpen && <div className="bz-sidebar-backdrop" onClick={() => setMenuOpen(false)} />}
      <main className="bz-main">
        <div className="bz-topbar">
          <div className="bz-topbar-left">
            <button
              type="button"
              className="bz-menu-btn"
              aria-label="Menu"
              aria-expanded={menuOpen}
              aria-controls="bz-sidebar"
              onClick={() => setMenuOpen(o => !o)}
            >
              <span /><span /><span />
            </button>
            <h1 className="bz-topbar-title">{title}</h1>
            {subtitle && <span className="bz-topbar-breadcrumb">{subtitle}</span>}
          </div>
          <div className="bz-topbar-right">
            {actions}
            <Link href="/conversations?show=waiting" className="bz-bell" aria-label={bellLabel} title={bellLabel}>
              <BellIcon size={17} />
              {waiting > 0 && <span className="bz-bell-dot" />}
            </Link>
          </div>
        </div>
        <div className="bz-content">
          <ShopNotice />
          {children}
        </div>
      </main>
      {user?.tour_seen === false && <Tour />}
    </div>
  );
}
