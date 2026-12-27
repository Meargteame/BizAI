import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  HomeIcon, SparklesIcon, MessagesIcon, CalendarIcon,
  SettingsIcon, PackageIcon, UsersIcon, ZapIcon, LogOutIcon,
} from '../icons/Icons';

const NAV = [
  { to: '/dashboard', icon: HomeIcon, label: 'Dashboard' },
  { to: '/ai', icon: SparklesIcon, label: 'AI Co-Pilot' },
  { to: '/leads', icon: UsersIcon, label: 'Leads' },
  { to: '/appointments', icon: CalendarIcon, label: 'Appointments' },
  { to: '/products', icon: PackageIcon, label: 'Products' },
  { to: '/conversations', icon: MessagesIcon, label: 'Conversations' },
];

const BOTTOM_NAV = [
  { to: '/integrations', icon: ZapIcon, label: 'Integrations' },
  { to: '/settings', icon: SettingsIcon, label: 'Settings' },
];

export default function Sidebar() {
  const { user, business, logout } = useAuth();
  const initials = user?.name?.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) || 'U';
  const bizInitial = business?.name?.[0]?.toUpperCase() || 'B';

  return (
    <aside className="bz-sidebar">
      {/* Logo */}
      <div className="bz-sidebar-logo">
        <div className="bz-sidebar-logo-mark">{bizInitial}</div>
        <span className="bz-sidebar-logo-name">{business?.name || 'BizAI'}</span>
      </div>

      {/* Nav */}
      <nav className="bz-sidebar-nav">
        {NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `bz-nav-item${isActive ? ' active' : ''}`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </NavLink>
        ))}

        <div className="bz-sep" style={{ margin: '10px 4px' }} />

        {BOTTOM_NAV.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => `bz-nav-item${isActive ? ' active' : ''}`}
          >
            <Icon size={16} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* User */}
      <div className="bz-sidebar-bottom">
        <div className="bz-user-card">
          <div className="bz-user-avatar">{initials}</div>
          <div className="bz-user-info">
            <div className="bz-user-name">{user?.name}</div>
            <div className="bz-user-role">Owner</div>
          </div>
        </div>
        <button className="bz-sidebar-logout" onClick={logout}>
          <LogOutIcon size={15} />
          <span>Log out</span>
        </button>
      </div>
    </aside>
  );
}
