import React from 'react';
import Sidebar from './Sidebar';

export default function Layout({ children, title, subtitle, actions }) {
  return (
    <div className="bz-app">
      <Sidebar />
      <main className="bz-main">
        <div className="bz-topbar">
          <div className="bz-topbar-left">
            {title && <span className="bz-topbar-title">{title}</span>}
            {subtitle && <span className="bz-topbar-breadcrumb">· {subtitle}</span>}
          </div>
          {actions && <div className="bz-topbar-right">{actions}</div>}
        </div>
        <div className="bz-content">
          {children}
        </div>
      </main>
    </div>
  );
}
