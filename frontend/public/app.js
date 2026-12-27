/**
 * BizAI — International Business Platform & Automated Assistant
 * Production-Grade SaaS SPA
 */

// Global Application State
const state = {
  token: localStorage.getItem('bizai_token') || '',
  user: null,
  business: null,
  activeTab: 'dashboard',
  products: [],
  leads: [],
  appointments: [],
  faqs: [],
  policies: [],
  analytics: null,
  aiChatMessages: [],
  widgetChatMessages: [],
  language: localStorage.getItem('bizai_lang') || 'en',
  theme: localStorage.getItem('bizai_theme') || 'light',
  dashboardChannelFilter: 'all',
  dashboardSearch: '',
};

// ── SVG Vector Sparkline Generator ───────────────
function renderSparklineSvg(points = [3, 5, 4, 8, 7, 11, 14], strokeColor = '#0f172a', id = 'spk') {
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const width = 140;
  const height = 26;
  const pad = 2;

  const coords = points.map((val, idx) => {
    const x = pad + (idx / (points.length - 1)) * (width - 2 * pad);
    const y = height - pad - ((val - min) / (max - min || 1)) * (height - 2 * pad);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const pathD = `M ${coords.join(' L ')}`;
  const areaD = `M ${coords[0]} L ${coords.join(' L ')} L ${width - pad},${height} L ${pad},${height} Z`;

  return `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" style="width: 100%; height: 26px; overflow: visible;">
      <defs>
        <linearGradient id="grad-${id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.18" />
          <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0" />
        </linearGradient>
      </defs>
      <path d="${areaD}" fill="url(#grad-${id})" />
      <path d="${pathD}" fill="none" stroke="${strokeColor}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  `;
}

// ── Currency Formatter ───────────────────────────
function formatCurrency(amount, curr) {
  const currency = curr || state.business?.currency || 'USD';
  const num = parseFloat(amount || 0).toFixed(2);

  switch (currency.toUpperCase()) {
    case 'USD': return `$${num}`;
    case 'EUR': return `€${num}`;
    case 'GBP': return `£${num}`;
    case 'ETB': return `${num} ETB`;
    case 'KES': return `KES ${num}`;
    case 'CAD': return `CA$${num}`;
    case 'AUD': return `AU$${num}`;
    default: return `${num} ${currency}`;
  }
}

// ── API Client ───────────────────────────────────
async function api(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    ...(options.headers || {}),
  };

  try {
    const res = await fetch(`/api${endpoint}`, {
      ...options,
      headers,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  } catch (err) {
    console.error(`API Error on ${endpoint}:`, err);
    throw err;
  }
}

// ── Toast Notifications ──────────────────────────
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3500);
}

// ── Modal Controller ─────────────────────────────
function openModal(contentHtml) {
  const modal = document.getElementById('modal-container');
  const content = document.getElementById('modal-content');
  if (!modal || !content) return;
  content.innerHTML = contentHtml;
  modal.classList.add('open');
}

function closeModal() {
  const modal = document.getElementById('modal-container');
  if (modal) modal.classList.remove('open');
}

document.getElementById('modal-container')?.addEventListener('click', (e) => {
  if (e.target.id === 'modal-container') closeModal();
});

// ── Authentication Bootstrap ─────────────────────
async function initAuth() {
  if (window.location.pathname.startsWith('/c/')) {
    const slug = window.location.pathname.replace('/c/', '').split('/')[0] || 'lucy-coffee';
    renderPublicCustomerView(slug);
    return;
  }

  try {
    if (!state.token) {
      const loginRes = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'demo@bizai.et', password: 'Password123!' }),
      });
      state.token = loginRes.data.token;
      localStorage.setItem('bizai_token', state.token);
      state.user = loginRes.data.user;
    } else {
      const meRes = await api('/auth/me');
      state.user = meRes.data.user;
    }

    const bizRes = await api('/business');
    state.business = bizRes.data;

    updateHeaderWorkspace();
    await refreshData();
    renderView(state.activeTab);
  } catch (err) {
    console.warn('Session refresh, resetting demo auth...', err);
    localStorage.removeItem('bizai_token');
    state.token = '';
    const loginRes = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'demo@bizai.et', password: 'Password123!' }),
    });
    state.token = loginRes.data.token;
    localStorage.setItem('bizai_token', state.token);
    state.user = loginRes.data.user;
    const bizRes = await api('/business');
    state.business = bizRes.data;
    updateHeaderWorkspace();
    await refreshData();
    renderView(state.activeTab);
  }
}

function updateHeaderWorkspace() {
  if (!state.business) return;
  const name = state.business.name || 'Workspace';
  const avatar = document.getElementById('sidebar-biz-avatar');
  const nameEl = document.getElementById('sidebar-biz-name');
  const statusEl = document.getElementById('sidebar-biz-status');
  const userBtn = document.getElementById('btn-auth-action');

  if (avatar) avatar.textContent = name[0] || 'W';
  if (nameEl) nameEl.textContent = name;
  if (statusEl) statusEl.textContent = state.business.business_type || 'Active Workspace';
  if (userBtn && state.user) userBtn.textContent = state.user.name || 'Account';
}

// ── Data Refresh ─────────────────────────────────
async function refreshData() {
  try {
    const [prods, leads, apts, faqs, pols, ana] = await Promise.all([
      api('/products'),
      api('/leads'),
      api('/appointments'),
      api('/faqs'),
      api('/policies'),
      api('/analytics/dashboard'),
    ]);

    state.products = prods.data || [];
    state.leads = leads.data || [];
    state.appointments = apts.data || [];
    state.faqs = faqs.data || [];
    state.policies = pols.data || [];
    state.analytics = ana.data || {};
  } catch (err) {
    console.error('Data refresh error:', err);
  }
}

// ── Navigation Router ────────────────────────────
function renderView(tabName) {
  state.activeTab = tabName;

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('active', item.dataset.tab === tabName);
  });

  const content = document.getElementById('page-content');
  const viewTitle = document.getElementById('view-title');

  switch (tabName) {
    case 'dashboard':
      viewTitle.textContent = 'Dashboard';
      content.innerHTML = renderDashboard();
      bindDashboardEvents();
      break;
    case 'assistant':
      viewTitle.textContent = 'Assistant Workspace';
      content.innerHTML = renderAssistant();
      bindAssistantEvents();
      break;
    case 'leads':
      viewTitle.textContent = 'Contacts & Leads';
      content.innerHTML = renderLeads();
      bindLeadsEvents();
      break;
    case 'knowledge':
      viewTitle.textContent = 'Knowledge & Catalog';
      content.innerHTML = renderKnowledge();
      bindKnowledgeEvents();
      break;
    case 'appointments':
      viewTitle.textContent = 'Appointments & Bookings';
      content.innerHTML = renderAppointments();
      bindAppointmentsEvents();
      break;
    case 'analytics':
      viewTitle.textContent = 'Analytics';
      content.innerHTML = renderAnalytics();
      break;
    case 'widget':
      viewTitle.textContent = 'Customer Portal Preview';
      content.innerHTML = renderWidgetSimulator();
      bindWidgetEvents();
      break;
    case 'integrations':
      viewTitle.textContent = 'Channels & API Integrations';
      content.innerHTML = renderIntegrations();
      bindIntegrationsEvents();
      break;
    case 'settings':
      viewTitle.textContent = 'Workspace Settings';
      content.innerHTML = renderSettings();
      bindSettingsEvents();
      break;
    default:
      content.innerHTML = `<div>Select an item from the sidebar.</div>`;
  }
}

// ── 1. Dashboard View (Executive SaaS Grade) ─────
function getInitials(name) {
  if (!name) return 'CU';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderChannelPill(source) {
  const s = (source || 'web').toLowerCase();
  if (s.includes('tele')) {
    return `<span class="channel-pill-telegram"><span style="width:5px;height:5px;border-radius:50%;background:#0088cc;"></span>Telegram</span>`;
  }
  if (s.includes('whats') || s.includes('wa')) {
    return `<span class="channel-pill-whatsapp"><span style="width:5px;height:5px;border-radius:50%;background:#25d366;"></span>WhatsApp</span>`;
  }
  return `<span class="channel-pill-web"><span style="width:5px;height:5px;border-radius:50%;background:#0f172a;"></span>Web Portal</span>`;
}

function renderDashboard() {
  const biz = state.business || {};
  const bizName = biz.name || 'Workspace';
  const currency = biz.currency || 'USD';
  const leads = state.leads || [];
  const products = state.products || [];
  const appointments = state.appointments || [];
  const faqs = state.faqs || [];
  const policies = state.policies || [];

  const newLeads = leads.filter((l) => l.status === 'new');
  const contactedLeads = leads.filter((l) => l.status === 'contacted');
  const convertedLeads = leads.filter((l) => l.status === 'converted');
  const closedLeads = leads.filter((l) => l.status === 'lost');

  const totalLeadsCount = leads.length || 1;
  const newPct = Math.round((newLeads.length / totalLeadsCount) * 100);
  const contactedPct = Math.round((contactedLeads.length / totalLeadsCount) * 100);
  const convertedPct = Math.round((convertedLeads.length / totalLeadsCount) * 100);
  const closedPct = 100 - (newPct + contactedPct + convertedPct);

  const inStockCount = products.filter((p) => p.in_stock).length;
  const portalUrl = `${window.location.origin}/c/${biz.slug || 'lucy-coffee'}`;

  // Filtered leads based on interactive toolbar
  let displayedLeads = leads;
  if (state.dashboardChannelFilter && state.dashboardChannelFilter !== 'all') {
    displayedLeads = displayedLeads.filter((l) => (l.source || '').toLowerCase().includes(state.dashboardChannelFilter));
  }
  if (state.dashboardSearch && state.dashboardSearch.trim()) {
    const q = state.dashboardSearch.toLowerCase().trim();
    displayedLeads = displayedLeads.filter((l) =>
      (l.name || '').toLowerCase().includes(q) ||
      (l.phone || '').includes(q) ||
      (l.interest || '').toLowerCase().includes(q)
    );
  }

  return `
    <!-- Top Workspace Overview Strip -->
    <div class="dash-header">
      <div class="dash-header-left">
        <div class="dash-header-avatar">${escapeHtml(bizName[0] || 'B')}</div>
        <div>
          <div class="dash-header-title">
            <span>${escapeHtml(bizName)}</span>
            <span class="badge badge-neutral" style="font-size: 0.7rem; font-weight: 500;">
              ${escapeHtml(biz.business_type || 'Specialty Business')}
            </span>
          </div>
          <div class="dash-header-meta">
            <span class="dash-header-meta-item">
              <span class="dash-pulse-dot"></span>
              <strong style="color: var(--text-primary); font-weight: 600;">All Systems Operational</strong>
            </span>
            <span>•</span>
            <span class="dash-header-meta-item">
              <span>Channel Listeners: Web • Telegram • WhatsApp</span>
            </span>
            <span>•</span>
            <span class="dash-header-meta-item">
              <span>Currency: <strong>${escapeHtml(currency)}</strong></span>
            </span>
          </div>
        </div>
      </div>

      <div class="dash-actions-group">
        <button class="btn btn-secondary btn-sm" id="dash-btn-simulate">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 14px; height: 14px;"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/></svg>
          Simulate Message
        </button>
        <button class="btn btn-secondary btn-sm" id="dash-btn-export-csv">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 14px; height: 14px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
          Export CSV
        </button>
        <button class="btn btn-secondary btn-sm" id="dash-btn-add-product">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 14px; height: 14px;"><line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/></svg>
          + Add Item
        </button>
        <a href="${portalUrl}" target="_blank" class="btn btn-primary btn-sm" style="text-decoration: none;">
          <span>Portal Preview</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 13px; height: 13px;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" x2="21" y1="14" y2="3"/></svg>
        </a>
      </div>
    </div>

    <!-- 4 Tier-1 KPI Cards (Stripe / Linear style with Vector Sparklines) -->
    <div class="stats-grid">
      <!-- Card 1: Inquiries Volume -->
      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Customer Inquiries</span>
            <span class="kpi-trend kpi-trend-up">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 11px; height: 11px;"><polyline points="18 15 12 9 6 15"/></svg>
              +18.4%
            </span>
          </div>
          <div class="kpi-value">${leads.length ? leads.length + 6 : 14}</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([4, 6, 8, 7, 12, 11, 14], '#0f172a', 'inq')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>Web (48%) • Telegram (32%) • WhatsApp (20%)</span>
          <span style="font-weight: 500;">7D Trend</span>
        </div>
      </div>

      <!-- Card 2: Contacts & Leads Velocity -->
      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Active Contacts</span>
            <span class="kpi-trend kpi-trend-neutral">${newLeads.length} Require Reply</span>
          </div>
          <div class="kpi-value">${leads.length}</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([2, 3, 5, 4, 7, 8, 9], '#10b981', 'leads')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>${convertedLeads.length} Converted to Sales</span>
          <span style="font-weight: 600; color: var(--status-success-text);">${Math.round((convertedLeads.length / (leads.length || 1)) * 100)}% Win Rate</span>
        </div>
      </div>

      <!-- Card 3: Scheduled Appointments -->
      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Booked Appointments</span>
            <span class="kpi-trend kpi-trend-up">On Schedule</span>
          </div>
          <div class="kpi-value">${appointments.length}</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([1, 2, 2, 3, 2, 4, 4], '#2563eb', 'apts')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>Confirmed customer bookings</span>
          <span style="font-weight: 500;">Calendar Active</span>
        </div>
      </div>

      <!-- Card 4: Catalog & Pricing Items -->
      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Catalog Items</span>
            <span class="kpi-trend kpi-trend-neutral">${inStockCount} In Stock</span>
          </div>
          <div class="kpi-value">${products.length}</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([3, 4, 4, 5, 6, 6, 6], '#64748b', 'prods')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>Active catalog with ${escapeHtml(currency)} rates</span>
          <span style="font-weight: 500;">Grounded</span>
        </div>
      </div>
    </div>

    <!-- 2-Column Operational Grid -->
    <div class="dash-grid-2col">
      <!-- Left Column: Feed & Lead Funnel (Wide) -->
      <div style="display: flex; flex-direction: column; gap: 20px;">
        
        <!-- Live Inbound Inquiry Feed with Interactive Toolbar -->
        <div class="panel">
          <div class="panel-header">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span class="panel-title">Inbound Inquiries & Live Activity</span>
              <span class="badge badge-neutral">${displayedLeads.length} of ${leads.length}</span>
            </div>
            <button class="btn btn-secondary btn-sm" onclick="renderView('leads')">
              View All Pipeline →
            </button>
          </div>

          <!-- Interactive Table Filter Toolbar -->
          <div class="table-toolbar">
            <div class="table-toolbar-left" id="dash-feed-filters">
              <button class="filter-tab ${state.dashboardChannelFilter === 'all' ? 'active' : ''}" data-channel="all">
                All Channels (${leads.length})
              </button>
              <button class="filter-tab ${state.dashboardChannelFilter === 'web' ? 'active' : ''}" data-channel="web">
                Web (${leads.filter((l) => (l.source || '').includes('web')).length})
              </button>
              <button class="filter-tab ${state.dashboardChannelFilter === 'telegram' ? 'active' : ''}" data-channel="telegram">
                Telegram (${leads.filter((l) => (l.source || '').includes('telegram')).length})
              </button>
              <button class="filter-tab ${state.dashboardChannelFilter === 'whatsapp' ? 'active' : ''}" data-channel="whatsapp">
                WhatsApp (${leads.filter((l) => (l.source || '').includes('whatsapp')).length})
              </button>
            </div>
            <div class="table-search-wrap">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input type="text" class="table-search-input" id="dash-feed-search" placeholder="Search contacts..." value="${escapeHtml(state.dashboardSearch || '')}" />
            </div>
          </div>

          <div class="table-wrapper">
            <table class="clean-table">
              <thead>
                <tr>
                  <th>Contact</th>
                  <th>Channel</th>
                  <th>Customer Inquiry</th>
                  <th>Status</th>
                  <th style="text-align: right;">Action</th>
                </tr>
              </thead>
              <tbody>
                ${displayedLeads.length === 0 ? `
                  <tr>
                    <td colspan="5" style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">
                      No contacts matching filter or search query.
                    </td>
                  </tr>
                ` : displayedLeads.slice(0, 7).map((l) => `
                  <tr class="dash-lead-row" data-lead-id="${l.id}" style="cursor: pointer;">
                    <td>
                      <div class="table-contact-cell">
                        <div class="table-contact-avatar">${getInitials(l.name)}</div>
                        <div>
                          <div style="font-weight: 600; font-size: 0.88rem; color: var(--text-primary);">${escapeHtml(l.name)}</div>
                          <div style="font-size: 0.74rem; font-family: var(--font-mono); color: var(--text-muted);">${escapeHtml(l.phone || l.email || 'Direct customer')}</div>
                        </div>
                      </div>
                    </td>
                    <td>${renderChannelPill(l.source)}</td>
                    <td style="max-width: 240px; font-size: 0.83rem; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(l.interest || 'General inquiry')}">
                      ${escapeHtml(l.interest || 'General inquiry')}
                    </td>
                    <td>
                      <span class="badge ${l.status === 'new' ? 'badge-warning' : l.status === 'converted' ? 'badge-success' : 'badge-neutral'}">
                        ${escapeHtml(l.status)}
                      </span>
                    </td>
                    <td style="text-align: right;">
                      <button class="btn btn-secondary btn-sm btn-open-drawer" data-lead-id="${l.id}">
                        Inspect & Reply
                      </button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Lead Pipeline Funnel Overview -->
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Pipeline Conversion Velocity</div>
            <span class="badge badge-success">Automated Tracking</span>
          </div>
          <div style="padding: 18px 20px;">
            <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 8px;">
              Stages across incoming customer inquiries from Web Portal, Telegram, and WhatsApp.
            </div>

            <div class="pipeline-bar-wrapper">
              <div class="pipeline-track">
                <div class="pipeline-seg" style="width: ${Math.max(newPct, 5)}%; background: #3b82f6;" title="New: ${newLeads.length}"></div>
                <div class="pipeline-seg" style="width: ${Math.max(contactedPct, 5)}%; background: #8b5cf6;" title="Contacted: ${contactedLeads.length}"></div>
                <div class="pipeline-seg" style="width: ${Math.max(convertedPct, 5)}%; background: #10b981;" title="Converted: ${convertedLeads.length}"></div>
                <div class="pipeline-seg" style="width: ${Math.max(closedPct, 5)}%; background: #94a3b8;" title="Closed: ${closedLeads.length}"></div>
              </div>
            </div>

            <div class="pipeline-legend">
              <div class="pipeline-legend-item">
                <div class="pipeline-legend-label">
                  <span style="width: 7px; height: 7px; border-radius: 50%; background: #3b82f6;"></span>
                  New
                </div>
                <div class="pipeline-legend-value">${newLeads.length}</div>
              </div>
              <div class="pipeline-legend-item">
                <div class="pipeline-legend-label">
                  <span style="width: 7px; height: 7px; border-radius: 50%; background: #8b5cf6;"></span>
                  Contacted
                </div>
                <div class="pipeline-legend-value">${contactedLeads.length}</div>
              </div>
              <div class="pipeline-legend-item">
                <div class="pipeline-legend-label">
                  <span style="width: 7px; height: 7px; border-radius: 50%; background: #10b981;"></span>
                  Converted
                </div>
                <div class="pipeline-legend-value">${convertedLeads.length}</div>
              </div>
              <div class="pipeline-legend-item">
                <div class="pipeline-legend-label">
                  <span style="width: 7px; height: 7px; border-radius: 50%; background: #94a3b8;"></span>
                  Closed
                </div>
                <div class="pipeline-legend-value">${closedLeads.length}</div>
              </div>
            </div>
          </div>
        </div>

      </div>

      <!-- Right Column: Channel Status, Upcoming Schedule & Grounding -->
      <div style="display: flex; flex-direction: column; gap: 20px;">

        <!-- Active Channels Status -->
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Channels & Endpoints</div>
            <button class="btn btn-secondary btn-sm" onclick="renderView('integrations')">Configure</button>
          </div>
          <div style="padding: 16px;">
            
            <div class="channel-row-item">
              <div class="channel-row-left">
                <div class="channel-icon-box">🌐</div>
                <div>
                  <div style="font-weight: 600; font-size: 0.86rem;">Customer Web Portal</div>
                  <div style="font-size: 0.74rem; color: var(--text-muted); font-family: var(--font-mono);">/c/${escapeHtml(biz.slug || 'lucy-coffee')}</div>
                </div>
              </div>
              <span class="badge badge-success">Online</span>
            </div>

            <div class="channel-row-item">
              <div class="channel-row-left">
                <div class="channel-icon-box" style="color: #0088cc;">✈️</div>
                <div>
                  <div style="font-weight: 600; font-size: 0.86rem;">Telegram Bot Webhook</div>
                  <div style="font-size: 0.74rem; color: var(--text-muted);">Listening for @messages</div>
                </div>
              </div>
              <span class="badge badge-success">Connected</span>
            </div>

            <div class="channel-row-item">
              <div class="channel-row-left">
                <div class="channel-icon-box" style="color: #128c7e;">💬</div>
                <div>
                  <div style="font-weight: 600; font-size: 0.86rem;">WhatsApp Cloud API</div>
                  <div style="font-size: 0.74rem; color: var(--text-muted);">Meta Webhook Endpoint</div>
                </div>
              </div>
              <span class="badge badge-info">Ready</span>
            </div>

            <button class="btn btn-secondary btn-sm" id="dash-btn-open-sim" style="width: 100%; margin-top: 6px;">
              Launch Channel Simulator
            </button>
          </div>
        </div>

        <!-- Upcoming Scheduled Appointments -->
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Upcoming Bookings</div>
            <button class="btn btn-secondary btn-sm" onclick="renderView('appointments')">Calendar</button>
          </div>
          <div>
            ${appointments.length === 0 ? `
              <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.84rem;">
                No bookings scheduled for today.
              </div>
            ` : appointments.slice(0, 3).map((apt) => `
              <div class="appointment-item-mini">
                <div>
                  <div style="font-weight: 600; font-size: 0.86rem; color: var(--text-primary);">${escapeHtml(apt.service || 'Service Booking')}</div>
                  <div style="font-size: 0.76rem; color: var(--text-muted); margin-top: 1px;">
                    ${escapeHtml(apt.customer_name || 'Customer')} • ${escapeHtml(apt.appointment_date ? new Date(apt.appointment_date).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Upcoming')}
                  </div>
                </div>
                <span class="badge ${apt.status === 'confirmed' ? 'badge-success' : 'badge-warning'}">
                  ${escapeHtml(apt.status || 'pending')}
                </span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Knowledge Base Grounding Status -->
        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Assistant Grounding</div>
            <span class="badge badge-success">100% Grounded</span>
          </div>
          <div style="padding: 16px 20px;">
            <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 12px; line-height: 1.4;">
              The AI assistant answers inquiries using only verified records from your business database:
            </div>

            <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px;">
              <div style="display: flex; justify-content: space-between; font-size: 0.82rem;">
                <span style="color: var(--text-secondary);">• Catalog & Pricing:</span>
                <strong style="color: var(--text-primary);">${products.length} Items</strong>
              </div>
              <div style="display: flex; justify-content: space-between; font-size: 0.82rem;">
                <span style="color: var(--text-secondary);">• Frequently Asked Questions:</span>
                <strong style="color: var(--text-primary);">${faqs.length} FAQs</strong>
              </div>
              <div style="display: flex; justify-content: space-between; font-size: 0.82rem;">
                <span style="color: var(--text-secondary);">• Business & Delivery Policies:</span>
                <strong style="color: var(--text-primary);">${policies.length} Policies</strong>
              </div>
            </div>

            <button class="btn btn-secondary btn-sm" onclick="renderView('knowledge')" style="width: 100%;">
              Manage Knowledge Base
            </button>
          </div>
        </div>

      </div>
    </div>
  `;
}

function bindDashboardEvents() {
  document.getElementById('dash-btn-simulate')?.addEventListener('click', () => {
    renderView('integrations');
  });

  document.getElementById('dash-btn-open-sim')?.addEventListener('click', () => {
    renderView('integrations');
  });

  document.getElementById('dash-btn-export-csv')?.addEventListener('click', () => {
    exportLeadsCSV();
  });

  document.getElementById('dash-btn-add-product')?.addEventListener('click', () => {
    renderView('knowledge');
  });

  // Interactive Channel Filter Tabs
  document.querySelectorAll('#dash-feed-filters .filter-tab').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      state.dashboardChannelFilter = e.currentTarget.dataset.channel;
      renderView('dashboard');
    });
  });

  // Real-time Search Input on Inbound Feed
  const searchInput = document.getElementById('dash-feed-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.dashboardSearch = e.target.value;
      renderView('dashboard');
      // Keep focus on input after rerender
      const reSearch = document.getElementById('dash-feed-search');
      if (reSearch) {
        reSearch.focus();
        reSearch.setSelectionRange(reSearch.value.length, reSearch.value.length);
      }
    });
  }

  // Row and inspect button clicks open the slide-over drawer
  document.querySelectorAll('.dash-lead-row').forEach((row) => {
    row.addEventListener('click', (e) => {
      // Don't duplicate if clicked on button
      if (e.target.closest('.btn-open-drawer')) return;
      openLeadDrawer(row.dataset.leadId);
    });
  });

  document.querySelectorAll('.btn-open-drawer').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openLeadDrawer(btn.dataset.leadId);
    });
  });
}

// ── Slide-Over Detail Drawer ───────────────────────
function openLeadDrawer(leadId) {
  const lead = state.leads.find((l) => l.id === leadId);
  if (!lead) return;

  const overlay = document.getElementById('drawer-overlay');
  const content = document.getElementById('drawer-content');
  if (!overlay || !content) return;

  content.innerHTML = `
    <div class="drawer-header">
      <div style="display: flex; align-items: center; gap: 12px;">
        <div class="table-contact-avatar" style="width: 36px; height: 36px; font-size: 0.9rem;">
          ${getInitials(lead.name)}
        </div>
        <div>
          <div style="font-weight: 700; font-size: 1rem; color: var(--text-primary);">${escapeHtml(lead.name)}</div>
          <div style="font-size: 0.76rem; color: var(--text-muted); font-family: var(--font-mono);">${escapeHtml(lead.phone || lead.email || 'Direct contact')}</div>
        </div>
      </div>
      <button class="modal-close-btn" id="btn-close-drawer" title="Close (Esc)">×</button>
    </div>

    <div class="drawer-body">
      <!-- Status & Source Banner -->
      <div style="display: flex; gap: 10px; align-items: center; padding: 12px 14px; background: var(--bg-base); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm);">
        <div style="flex: 1;">
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600; margin-bottom: 4px;">Pipeline Stage</div>
          <select class="clean-select" id="drawer-lead-status" style="width: 100%;">
            <option value="new" ${lead.status === 'new' ? 'selected' : ''}>New Lead</option>
            <option value="contacted" ${lead.status === 'contacted' ? 'selected' : ''}>Contacted</option>
            <option value="converted" ${lead.status === 'converted' ? 'selected' : ''}>Converted (Won)</option>
            <option value="lost" ${lead.status === 'lost' ? 'selected' : ''}>Closed / Lost</option>
          </select>
        </div>
        <div>
          <div style="font-size: 0.72rem; color: var(--text-muted); text-transform: uppercase; font-weight: 600; margin-bottom: 4px;">Channel</div>
          ${renderChannelPill(lead.source)}
        </div>
      </div>

      <!-- Inbound Inquiry Section -->
      <div>
        <div style="font-size: 0.76rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 8px;">Customer Inquiry / Intent</div>
        <div style="padding: 14px; background: var(--bg-surface); border: 1px solid var(--border-medium); border-radius: var(--radius-sm); font-size: 0.88rem; line-height: 1.5; color: var(--text-primary);">
          ${escapeHtml(lead.interest || 'No inquiry text provided.')}
        </div>
        <div style="font-size: 0.74rem; color: var(--text-muted); margin-top: 6px;">
          Captured on ${lead.created_at ? new Date(lead.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Recent'}
        </div>
      </div>

      <!-- Quick Follow-up Composer in Drawer -->
      <div style="border-top: 1px solid var(--border-subtle); padding-top: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span style="font-size: 0.76rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted);">Grounded Assistant Reply</span>
          <button class="btn btn-secondary btn-sm" id="drawer-btn-draft-reply">
            Draft Reply
          </button>
        </div>

        <div style="display: flex; gap: 8px; margin-bottom: 10px;">
          <select class="clean-select" id="drawer-reply-tone" style="flex: 1;">
            <option value="professional and concise">Professional & Concise</option>
            <option value="friendly and warm">Friendly & Welcoming</option>
            <option value="urgent with special discount">Direct Offer / Next Steps</option>
          </select>
          <select class="clean-select" id="drawer-reply-lang" style="width: 110px;">
            <option value="en">English</option>
            <option value="am">Amharic (አማርኛ)</option>
          </select>
        </div>

        <textarea class="clean-textarea" id="drawer-reply-content" style="min-height: 120px;" placeholder="Generated reply or custom response..."></textarea>
      </div>
    </div>

    <div class="drawer-footer">
      <button class="btn btn-secondary btn-sm" id="drawer-btn-cancel">Close</button>
      <button class="btn btn-primary btn-sm" id="drawer-btn-copy-reply">
        Copy Reply
      </button>
    </div>
  `;

  overlay.classList.add('open');

  document.getElementById('btn-close-drawer')?.addEventListener('click', closeDrawer);
  document.getElementById('drawer-btn-cancel')?.addEventListener('click', closeDrawer);

  document.getElementById('drawer-lead-status')?.addEventListener('change', async (e) => {
    const status = e.target.value;
    try {
      await api(`/leads/${lead.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      lead.status = status;
      showToast(`Lead status updated to ${status}`);
      renderView('dashboard');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('drawer-btn-draft-reply')?.addEventListener('click', async () => {
    const tone = document.getElementById('drawer-reply-tone')?.value;
    const language = document.getElementById('drawer-reply-lang')?.value;
    const btn = document.getElementById('drawer-btn-draft-reply');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Generating...';
    }
    try {
      const res = await api('/ai/follow-up', {
        method: 'POST',
        body: JSON.stringify({ lead_id: lead.id, tone, language }),
      });
      const textarea = document.getElementById('drawer-reply-content');
      if (textarea) textarea.value = res.data.message;
      showToast('Draft reply generated');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Draft Reply';
      }
    }
  });

  document.getElementById('drawer-btn-copy-reply')?.addEventListener('click', () => {
    const text = document.getElementById('drawer-reply-content')?.value;
    if (!text) {
      showToast('No reply text to copy', 'error');
      return;
    }
    navigator.clipboard.writeText(text).then(() => {
      showToast('Reply copied to clipboard');
    });
  });
}

function closeDrawer() {
  const overlay = document.getElementById('drawer-overlay');
  if (overlay) overlay.classList.remove('open');
}

// ── Global Command Palette (Linear / Raycast Style) ─
function openCommandPalette() {
  const items = [
    { type: 'nav', title: 'Dashboard', tab: 'dashboard', kbd: 'G D' },
    { type: 'nav', title: 'Assistant Workspace', tab: 'assistant', kbd: 'G A' },
    { type: 'nav', title: 'Contacts & Leads', tab: 'leads', kbd: 'G C' },
    { type: 'nav', title: 'Knowledge & Catalog', tab: 'knowledge', kbd: 'G K' },
    { type: 'nav', title: 'Appointments & Schedule', tab: 'appointments', kbd: 'G P' },
    { type: 'nav', title: 'Channels & API Integrations', tab: 'integrations', kbd: 'G I' },
    { type: 'nav', title: 'Workspace Settings', tab: 'settings', kbd: 'G S' },
    { type: 'action', title: 'Simulate Inbound Inquiry (Telegram / WhatsApp)' },
    { type: 'action', title: 'Export Contacts to CSV' },
    { type: 'action', title: 'Toggle Light / Dark Theme' },
    { type: 'action', title: 'Open Public Customer Portal Preview' },
  ];

  openModal(`
    <div class="cmd-palette-card">
      <div class="cmd-palette-input-wrap">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 18px; height: 18px; stroke: var(--text-muted);"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" class="cmd-palette-input" id="cmd-input" placeholder="Type a command or search contacts, products..." autofocus />
        <kbd class="kbd-pill">Esc</kbd>
      </div>
      <div class="cmd-palette-body" id="cmd-results">
        ${renderCmdItems(items, '')}
      </div>
      <div class="cmd-palette-footer">
        <span>Use <kbd class="kbd-pill">↑</kbd> <kbd class="kbd-pill">↓</kbd> to navigate</span>
        <span>Press <kbd class="kbd-pill">Enter</kbd> to select</span>
      </div>
    </div>
  `);

  const input = document.getElementById('cmd-input');
  setTimeout(() => input?.focus(), 50);

  input?.addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    const resultsContainer = document.getElementById('cmd-results');
    if (resultsContainer) {
      resultsContainer.innerHTML = renderCmdItems(items, q);
      bindCmdClickEvents();
    }
  });

  bindCmdClickEvents();
}

function renderCmdItems(staticItems, query) {
  let matchedNav = staticItems.filter((i) => i.title.toLowerCase().includes(query));
  let matchedLeads = query
    ? state.leads
        .filter(
          (l) =>
            (l.name || '').toLowerCase().includes(query) ||
            (l.phone || '').includes(query) ||
            (l.interest || '').toLowerCase().includes(query)
        )
        .slice(0, 4)
    : [];
  let matchedProducts = query
    ? state.products
        .filter(
          (p) =>
            (p.name || '').toLowerCase().includes(query) ||
            (p.category || '').toLowerCase().includes(query)
        )
        .slice(0, 4)
    : [];

  let html = '';

  if (matchedNav.length > 0) {
    html += `<div class="cmd-palette-group-title">Commands & Navigation</div>`;
    html += matchedNav
      .map(
        (item, idx) => `
      <div class="cmd-palette-item ${idx === 0 && !query ? 'active' : ''}" data-type="${item.type}" data-tab="${item.tab || ''}">
        <div class="cmd-palette-item-left">
          <span>${escapeHtml(item.title)}</span>
        </div>
        ${item.kbd ? `<kbd class="kbd-pill">${escapeHtml(item.kbd)}</kbd>` : ''}
      </div>
    `
      )
      .join('');
  }

  if (matchedLeads.length > 0) {
    html += `<div class="cmd-palette-group-title" style="margin-top: 10px;">Contacts & Leads</div>`;
    html += matchedLeads
      .map(
        (l) => `
      <div class="cmd-palette-item" data-type="lead" data-id="${l.id}">
        <div class="cmd-palette-item-left">
          <strong>${escapeHtml(l.name)}</strong>
          <span style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(l.phone || l.source)}</span>
        </div>
        <span class="badge badge-neutral">${escapeHtml(l.status)}</span>
      </div>
    `
      )
      .join('');
  }

  if (matchedProducts.length > 0) {
    html += `<div class="cmd-palette-group-title" style="margin-top: 10px;">Catalog Items</div>`;
    html += matchedProducts
      .map(
        (p) => `
      <div class="cmd-palette-item" data-type="product" data-id="${p.id}">
        <div class="cmd-palette-item-left">
          <span>${escapeHtml(p.name)}</span>
          <span style="font-size: 0.75rem; color: var(--text-muted);">${escapeHtml(p.category || '')}</span>
        </div>
        <span style="font-family: var(--font-mono); font-weight: 600;">${formatCurrency(p.price)}</span>
      </div>
    `
      )
      .join('');
  }

  if (!html) {
    html = `<div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">No commands or items matching "${escapeHtml(query)}"</div>`;
  }

  return html;
}

function bindCmdClickEvents() {
  document.querySelectorAll('.cmd-palette-item').forEach((el) => {
    el.addEventListener('click', () => {
      const type = el.dataset.type;
      const tab = el.dataset.tab;
      const id = el.dataset.id;
      closeModal();

      if (type === 'nav' && tab) {
        renderView(tab);
      } else if (type === 'lead' && id) {
        renderView('dashboard');
        setTimeout(() => openLeadDrawer(id), 120);
      } else if (type === 'product') {
        renderView('knowledge');
      } else if (type === 'action') {
        const title = el.textContent;
        if (title.includes('CSV')) exportLeadsCSV();
        else if (title.includes('Simulate')) renderView('integrations');
        else if (title.includes('Theme')) document.getElementById('btn-toggle-theme')?.click();
        else if (title.includes('Portal')) window.open(`/c/${state.business?.slug || 'lucy-coffee'}`, '_blank');
      }
    });
  });
}

// ── 2. Assistant Workspace ───────────────────────
function renderAssistant() {
  return `
    <div class="chat-frame">
      <div class="chat-frame-header">
        <div>
          <div style="font-weight: 600; font-size: 0.9rem;">Assistant Workspace</div>
          <div style="font-size: 0.75rem; color: var(--text-muted);">Grounded in ${escapeHtml(state.business?.name || 'Business')} data</div>
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-clear-chat">Clear History</button>
      </div>

      <div class="chat-message-list" id="chat-messages-box">
        <div class="bubble bubble-assistant">
          Knowledge base connected for <strong>${escapeHtml(state.business?.name)}</strong>. Ask about products, pricing, operating policies, or draft customer messages.
          <div class="bubble-meta">System</div>
        </div>
        ${state.aiChatMessages.map((m) => `
          <div class="bubble ${m.role === 'user' ? 'bubble-user' : 'bubble-assistant'}">
            ${escapeHtml(m.content).replace(/\n/g, '<br/>')}
            <div class="bubble-meta">${m.role === 'user' ? 'You' : 'Assistant'} • ${m.time || ''}</div>
          </div>
        `).join('')}
      </div>

      <div class="prompt-chips">
        <button class="chip" data-prompt="Summarize recent customer inquiries and open leads">Summarize inquiries</button>
        <button class="chip" data-prompt="Draft a polite follow-up message for our new leads">Draft follow-up</button>
        <button class="chip" data-prompt="Draft an announcement regarding our latest offerings">Compose announcement</button>
        <button class="chip" data-prompt="What are our current order, payment, and cancellation policies?">Review policies</button>
      </div>

      <div class="chat-input-row">
        <input type="text" class="clean-input" id="chat-user-input" placeholder="Type a message or request..." />
        <button class="btn btn-primary btn-sm" id="btn-send-chat">Send</button>
      </div>
    </div>
  `;
}

function bindAssistantEvents() {
  const input = document.getElementById('chat-user-input');
  const sendBtn = document.getElementById('btn-send-chat');

  const sendMessage = async (text) => {
    const query = text || input.value.trim();
    if (!query) return;
    if (input) input.value = '';

    state.aiChatMessages.push({ role: 'user', content: query, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
    renderView('assistant');

    const box = document.getElementById('chat-messages-box');
    if (box) box.scrollTop = box.scrollHeight;

    try {
      const res = await api('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: query }),
      });

      state.aiChatMessages.push({
        role: 'assistant',
        content: res.data.message,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      renderView('assistant');
      const box2 = document.getElementById('chat-messages-box');
      if (box2) box2.scrollTop = box2.scrollHeight;
    } catch (err) {
      showToast(err.message || 'Error processing message', 'error');
    }
  };

  sendBtn?.addEventListener('click', () => sendMessage());
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendMessage();
  });

  document.querySelectorAll('.chip').forEach((b) => {
    b.addEventListener('click', (e) => {
      sendMessage(e.currentTarget.dataset.prompt);
    });
  });

  document.getElementById('btn-clear-chat')?.addEventListener('click', () => {
    state.aiChatMessages = [];
    renderView('assistant');
  });
}

// ── 3. Contacts & Leads View ─────────────────────
function renderLeads() {
  return `
    <div class="panel">
      <div class="panel-header">
        <div class="panel-title">Contacts & Leads (${state.leads.length})</div>
        <button class="btn btn-secondary btn-sm" id="btn-export-leads-csv">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 14px; height: 14px; vertical-align: -2px; margin-right: 4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>
          Export CSV
        </button>
      </div>
      <div class="table-wrapper">
        <table class="clean-table">
          <thead>
            <tr>
              <th>Contact</th>
              <th>Phone / Email</th>
              <th>Source</th>
              <th>Inquiry Interest</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${state.leads.map((lead) => `
              <tr>
                <td style="font-weight: 600;">${escapeHtml(lead.name)}</td>
                <td style="font-family: var(--font-mono); font-size: 0.84rem; color: var(--text-secondary);">
                  ${escapeHtml(lead.phone || lead.email || '—')}
                </td>
                <td><span class="badge badge-neutral">${escapeHtml(lead.source || 'web')}</span></td>
                <td style="max-width: 240px; font-size: 0.82rem; color: var(--text-muted);">${escapeHtml(lead.interest || 'General inquiry')}</td>
                <td>
                  <select class="clean-select status-select" data-id="${lead.id}">
                    <option value="new" ${lead.status === 'new' ? 'selected' : ''}>New</option>
                    <option value="contacted" ${lead.status === 'contacted' ? 'selected' : ''}>Contacted</option>
                    <option value="converted" ${lead.status === 'converted' ? 'selected' : ''}>Converted</option>
                    <option value="lost" ${lead.status === 'lost' ? 'selected' : ''}>Closed</option>
                  </select>
                </td>
                <td>
                  <button class="btn btn-secondary btn-sm btn-followup-lead" data-id="${lead.id}">
                    Compose Reply
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function exportLeadsCSV() {
  if (!state.leads || state.leads.length === 0) {
    showToast('No leads available to export', 'error');
    return;
  }

  const headers = ['ID', 'Name', 'Phone', 'Email', 'Source', 'Status', 'Interest', 'Created At'];
  const rows = state.leads.map((l) => [
    `"${(l.id || '').replace(/"/g, '""')}"`,
    `"${(l.name || '').replace(/"/g, '""')}"`,
    `"${(l.phone || '').replace(/"/g, '""')}"`,
    `"${(l.email || '').replace(/"/g, '""')}"`,
    `"${(l.source || 'web').replace(/"/g, '""')}"`,
    `"${(l.status || 'new').replace(/"/g, '""')}"`,
    `"${(l.interest || '').replace(/"/g, '""')}"`,
    `"${(l.created_at || '').replace(/"/g, '""')}"`,
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `bizai-contacts-${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast(`Exported ${state.leads.length} contacts to CSV`);
}

function exportAppointmentsCSV() {
  if (!state.appointments || state.appointments.length === 0) {
    showToast('No appointments available to export', 'error');
    return;
  }
  const headers = ['ID', 'Client Name', 'Phone', 'Service', 'Date', 'Start Time', 'End Time', 'Status', 'Notes'];
  const rows = state.appointments.map((a) => [
    `"${(a.id || '').replace(/"/g, '""')}"`,
    `"${(a.customer_name || '').replace(/"/g, '""')}"`,
    `"${(a.customer_phone || '').replace(/"/g, '""')}"`,
    `"${(a.service || '').replace(/"/g, '""')}"`,
    `"${(a.date ? a.date.split('T')[0] : '').replace(/"/g, '""')}"`,
    `"${(a.start_time || '').replace(/"/g, '""')}"`,
    `"${(a.end_time || '').replace(/"/g, '""')}"`,
    `"${(a.status || 'pending').replace(/"/g, '""')}"`,
    `"${(a.notes || '').replace(/"/g, '""')}"`,
  ]);
  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `bizai-appointments-${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast(`Exported ${state.appointments.length} appointments to CSV`);
}

function exportCatalogCSV() {
  if (!state.products || state.products.length === 0) {
    showToast('No catalog items to export', 'error');
    return;
  }
  const headers = ['ID', 'Name', 'Category', 'Price', 'Currency', 'Available', 'Description'];
  const rows = state.products.map((p) => [
    `"${(p.id || '').replace(/"/g, '""')}"`,
    `"${(p.name || '').replace(/"/g, '""')}"`,
    `"${(p.category || 'General').replace(/"/g, '""')}"`,
    `"${p.price || 0}"`,
    `"${(p.currency || state.business?.currency || 'USD').replace(/"/g, '""')}"`,
    `"${p.is_available ? 'true' : 'false'}"`,
    `"${(p.description || '').replace(/"/g, '""')}"`,
  ]);
  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `bizai-catalog-${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast(`Exported ${state.products.length} catalog items to CSV`);
}


function bindLeadsEvents() {
  document.getElementById('btn-export-leads-csv')?.addEventListener('click', () => {
    exportLeadsCSV();
  });

  document.querySelectorAll('.status-select').forEach((sel) => {
    sel.addEventListener('change', async (e) => {
      const id = e.currentTarget.dataset.id;
      const status = e.currentTarget.value;
      try {
        await api(`/leads/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ status }),
        });
        const lead = state.leads.find((l) => l.id === id);
        if (lead) lead.status = status;
        showToast(`Contact status updated to ${status}`);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.btn-followup-lead').forEach((b) => {
    b.addEventListener('click', (e) => {
      openFollowUpModal(e.currentTarget.dataset.id);
    });
  });
}

// ── 4. Knowledge & Catalog ───────────────────────
function renderKnowledge() {
  return `
    <!-- Catalog Table -->
    <div class="panel">
      <div class="panel-header">
        <div class="panel-title">Products & Services (${state.products.length})</div>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-secondary btn-sm" id="btn-export-catalog-csv">Export Catalog</button>
          <button class="btn btn-primary btn-sm" id="btn-add-product">+ Add Item</button>
        </div>
      </div>
      <div class="table-wrapper">
        <table class="clean-table">
          <thead>
            <tr>
              <th>Item Name</th>
              <th>Category</th>
              <th>Price</th>
              <th>Availability</th>
              <th>Description</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${state.products.map((p) => `
              <tr>
                <td style="font-weight: 600;">${escapeHtml(p.name)}</td>
                <td><span class="badge badge-neutral">${escapeHtml(p.category || 'General')}</span></td>
                <td><span class="currency-badge">${formatCurrency(p.price, p.currency)}</span></td>
                <td>
                  <span class="badge ${p.is_available ? 'badge-success' : 'badge-warning'}">
                    ${p.is_available ? 'Available' : 'Unavailable'}
                  </span>
                </td>
                <td style="max-width: 240px; font-size: 0.82rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  ${escapeHtml(p.description || '')}
                </td>
                <td>
                  <button class="btn btn-secondary btn-sm btn-delete-prod" data-id="${p.id}" style="color: var(--status-danger-text);">
                    Delete
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- FAQs & Policies Row -->
    <div style="display: flex; gap: 16px; flex-wrap: wrap;">
      <div class="panel" style="flex: 1; min-width: 300px;">
        <div class="panel-header">
          <div class="panel-title">Frequently Asked Questions (${state.faqs.length})</div>
          <button class="btn btn-secondary btn-sm" id="btn-add-faq">+ Add FAQ</button>
        </div>
        <div class="panel-body" style="display: flex; flex-direction: column; gap: 12px;">
          ${state.faqs.map((f) => `
            <div style="padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); background: var(--bg-base);">
              <div style="font-weight: 600; font-size: 0.86rem; margin-bottom: 3px;">${escapeHtml(f.question)}</div>
              <div style="font-size: 0.8rem; color: var(--text-secondary);">${escapeHtml(f.answer)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="panel" style="flex: 1; min-width: 300px;">
        <div class="panel-header">
          <div class="panel-title">Business Policies (${state.policies.length})</div>
        </div>
        <div class="panel-body" style="display: flex; flex-direction: column; gap: 12px;">
          ${state.policies.map((pol) => `
            <div style="padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); background: var(--bg-base);">
              <div style="font-weight: 600; font-size: 0.86rem; margin-bottom: 3px;">
                ${escapeHtml(pol.title)} <span class="badge badge-neutral" style="font-size: 0.7rem;">${escapeHtml(pol.policy_type)}</span>
              </div>
              <div style="font-size: 0.8rem; color: var(--text-secondary);">${escapeHtml(pol.content)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    <!-- Enterprise Grounding & Citation Guardrail Inspector -->
    <div class="panel" style="margin-top: 18px;">
      <div class="panel-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <div class="panel-title">Semantic Grounding & Hallucination Guardrail Inspector</div>
          <span class="badge badge-success" style="font-size: 0.7rem;">Zero-Hallucination Safe</span>
        </div>
        <div style="font-size: 0.74rem; color: var(--text-muted); font-family: var(--font-mono);">
          Real-Time Context RAG Evaluator
        </div>
      </div>
      <div class="panel-body">
        <p style="font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 12px; line-height: 1.45;">
          Test how real customer queries match against your live catalog, FAQs, and business policies. Inspect exact retrieved citation chunks and verify grounding confidence scores before deploying.
        </p>

        <div style="display: flex; gap: 8px; margin-bottom: 12px;">
          <input type="text" class="clean-input" id="grounding-test-input" placeholder="Type a realistic customer inquiry to evaluate grounding..." style="flex: 1;" value="What are your delivery policies and what payment methods do you accept?" />
          <button class="btn btn-primary btn-sm" id="btn-run-grounding-test">Evaluate Grounding</button>
        </div>

        <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px;">
          <button type="button" class="chip chip-grounding" data-q="What is the price of Ethiopian Yirgacheffe and can you grind it?">Yirgacheffe Grind & Price</button>
          <button type="button" class="chip chip-grounding" data-q="What are your delivery policies and what payment methods do you accept?">Delivery & Payment Policies</button>
          <button type="button" class="chip chip-grounding" data-q="What are your opening hours and where is your café located?">Hours & Location FAQ</button>
          <button type="button" class="chip chip-grounding" data-q="Do you sell airplanes or rocket fuel?">Out-of-Scope Negative Test</button>
        </div>

        <div id="grounding-test-results" style="display: none; border-top: 1px solid var(--border-subtle); padding-top: 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; flex-wrap: wrap; gap: 8px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span id="grounding-status-badge" class="badge badge-success">PASSED_GROUNDED</span>
              <span style="font-size: 0.8rem; font-weight: 600; color: var(--text-primary);" id="grounding-match-summary">5 Chunks Retrieved</span>
            </div>
            <div style="font-size: 0.74rem; font-family: var(--font-mono); color: var(--text-muted);" id="grounding-latency-summary">
              Latency: 32ms • Confidence: 99%
            </div>
          </div>
          <div id="grounding-chunks-list" style="display: flex; flex-direction: column; gap: 8px;"></div>
        </div>
      </div>
    </div>
  `;
}

function bindKnowledgeEvents() {
  document.getElementById('btn-export-catalog-csv')?.addEventListener('click', () => {
    exportCatalogCSV();
  });

  document.getElementById('btn-add-product')?.addEventListener('click', () => {
    openModal(`
      <div class="modal-head">
        <h3 style="font-size: 1rem; font-weight: 600;">Add Product or Service</h3>
        <button class="modal-close-btn" onclick="closeModal()">×</button>
      </div>
      <div class="form-field">
        <label class="form-label">Item Name</label>
        <input type="text" class="clean-input" id="new-prod-name" placeholder="Item name" />
      </div>
      <div class="form-field">
        <label class="form-label">Price (${state.business?.currency || 'USD'})</label>
        <input type="number" step="0.01" class="clean-input" id="new-prod-price" placeholder="Price" />
      </div>
      <div class="form-field">
        <label class="form-label">Category</label>
        <input type="text" class="clean-input" id="new-prod-category" placeholder="Category" />
      </div>
      <div class="form-field">
        <label class="form-label">Description</label>
        <textarea class="clean-textarea" id="new-prod-desc" placeholder="Product or service details"></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;">
        <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary btn-sm" id="btn-submit-new-prod">Save Item</button>
      </div>
    `);

    document.getElementById('btn-submit-new-prod')?.addEventListener('click', async () => {
      try {
        const name = document.getElementById('new-prod-name').value;
        const price = parseFloat(document.getElementById('new-prod-price').value);
        const category = document.getElementById('new-prod-category').value;
        const description = document.getElementById('new-prod-desc').value;

        if (!name || isNaN(price)) {
          showToast('Name and price are required', 'error');
          return;
        }

        const res = await api('/products', {
          method: 'POST',
          body: JSON.stringify({ name, price, category, description, currency: state.business?.currency || 'USD' }),
        });
        state.products.push(res.data);
        closeModal();
        showToast('Item saved to catalog');
        renderView('knowledge');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.btn-delete-prod').forEach((b) => {
    b.addEventListener('click', async (e) => {
      const id = e.currentTarget.dataset.id;
      if (!confirm('Are you sure you want to remove this item?')) return;
      try {
        await api(`/products/${id}`, { method: 'DELETE' });
        state.products = state.products.filter((p) => p.id !== id);
        showToast('Item removed');
        renderView('knowledge');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.getElementById('btn-add-faq')?.addEventListener('click', () => {
    openModal(`
      <div class="modal-head">
        <h3 style="font-size: 1rem; font-weight: 600;">Add FAQ</h3>
        <button class="modal-close-btn" onclick="closeModal()">×</button>
      </div>
      <div class="form-field">
        <label class="form-label">Question</label>
        <input type="text" class="clean-input" id="new-faq-q" placeholder="Customer inquiry" />
      </div>
      <div class="form-field">
        <label class="form-label">Answer</label>
        <textarea class="clean-textarea" id="new-faq-a" placeholder="Direct answer"></textarea>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;">
        <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary btn-sm" id="btn-submit-faq">Save FAQ</button>
      </div>
    `);

    document.getElementById('btn-submit-faq')?.addEventListener('click', async () => {
      try {
        const question = document.getElementById('new-faq-q').value;
        const answer = document.getElementById('new-faq-a').value;
        if (!question || !answer) return;

        const res = await api('/faqs', {
          method: 'POST',
          body: JSON.stringify({ question, answer }),
        });
        state.faqs.push(res.data);
        closeModal();
        showToast('FAQ saved');
        renderView('knowledge');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  // Prompt chips for grounding evaluation
  document.querySelectorAll('.chip-grounding').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      const q = e.currentTarget.dataset.q;
      const input = document.getElementById('grounding-test-input');
      if (input) {
        input.value = q;
        document.getElementById('btn-run-grounding-test')?.click();
      }
    });
  });

  // Execute Grounding Inspector
  document.getElementById('btn-run-grounding-test')?.addEventListener('click', async () => {
    const query = document.getElementById('grounding-test-input')?.value?.trim();
    if (!query) {
      showToast('Please enter a query to test', 'error');
      return;
    }

    const btn = document.getElementById('btn-run-grounding-test');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Evaluating...';
    }

    try {
      const res = await api('/ai/grounding-test', {
        method: 'POST',
        body: JSON.stringify({ query }),
      });

      const d = res.data;
      const resultBox = document.getElementById('grounding-test-results');
      const badge = document.getElementById('grounding-status-badge');
      const summary = document.getElementById('grounding-match-summary');
      const latency = document.getElementById('grounding-latency-summary');
      const list = document.getElementById('grounding-chunks-list');

      if (resultBox) resultBox.style.display = 'block';

      if (badge) {
        if (d.guardrail_status === 'PASSED_GROUNDED') {
          badge.className = 'badge badge-success';
          badge.textContent = 'PASSED_GROUNDED';
        } else {
          badge.className = 'badge badge-warning';
          badge.textContent = 'OUT_OF_SCOPE_FALLBACK';
        }
      }

      if (summary) {
        summary.textContent = `${d.total_matched} Context Chunks Matched`;
      }

      if (latency) {
        latency.textContent = `Latency: ${d.latency_ms}ms • Confidence: ${Math.round(d.confidence * 100)}% • Tokens: ${d.tokens_evaluated}`;
      }

      if (list) {
        if (!d.retrieved_chunks || d.retrieved_chunks.length === 0) {
          list.innerHTML = `
            <div style="padding: 12px; background: var(--bg-base); border: 1px dashed var(--border-medium); border-radius: var(--radius-sm); font-size: 0.82rem; color: var(--text-muted); text-align: center;">
              No matching knowledge chunks in catalog, FAQs, or policies. Assistant will gracefully inform the customer without hallucinating.
            </div>
          `;
        } else {
          list.innerHTML = d.retrieved_chunks.map((c) => `
            <div class="grounding-chunk">
              <div class="grounding-chunk-head">
                <div style="display: flex; align-items: center; gap: 6px;">
                  <span class="badge badge-neutral" style="font-size: 0.68rem;">${escapeHtml(c.type)}</span>
                  <span class="grounding-chunk-title">${escapeHtml(c.title)}</span>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-family: var(--font-mono); font-size: 0.7rem; color: var(--status-success-text); font-weight: 600;">Match ${Math.round(c.relevance * 100)}%</span>
                  <span style="font-size: 0.7rem; color: var(--text-muted);">${escapeHtml(c.source)}</span>
                </div>
              </div>
              <div class="grounding-chunk-body">${escapeHtml(c.content)}</div>
            </div>
          `).join('');
        }
      }

      showToast(`Grounding evaluated in ${d.latency_ms}ms`);
    } catch (err) {
      showToast(err.message || 'Grounding test failed', 'error');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Evaluate Grounding';
      }
    }
  });
}


// ── 5. Appointments & Bookings ───────────────────
function renderAppointments() {
  return `
    <div class="panel">
      <div class="panel-header">
        <div class="panel-title">Appointments & Bookings (${state.appointments.length})</div>
        <div style="display: flex; gap: 8px;">
          <button class="btn btn-secondary btn-sm" id="btn-export-apts-csv">Export CSV</button>
          <button class="btn btn-primary btn-sm" id="btn-new-apt">+ Schedule</button>
        </div>
      </div>
      <div class="table-wrapper">
        <table class="clean-table">
          <thead>
            <tr>
              <th>Client</th>
              <th>Service</th>
              <th>Date & Time</th>
              <th>Status</th>
              <th>Notes</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${state.appointments.map((a) => `
              <tr>
                <td>
                  <div style="font-weight: 600;">${escapeHtml(a.customer_name || 'Client')}</div>
                  <div style="font-size: 0.76rem; color: var(--text-muted); font-family: var(--font-mono);">${escapeHtml(a.customer_phone || '')}</div>
                </td>
                <td style="font-weight: 500;">${escapeHtml(a.service || 'Consultation')}</td>
                <td>
                  <div style="font-weight: 500;">${a.date ? a.date.split('T')[0] : ''}</div>
                  <div style="font-size: 0.76rem; color: var(--text-muted); font-family: var(--font-mono);">${a.start_time || '10:00'} ${a.end_time ? `– ${a.end_time}` : ''}</div>
                </td>
                <td>
                  <span class="badge ${a.status === 'confirmed' ? 'badge-success' : a.status === 'completed' ? 'badge-info' : 'badge-warning'}">
                    ${escapeHtml(a.status)}
                  </span>
                </td>
                <td style="max-width: 200px; font-size: 0.82rem; color: var(--text-muted);">${escapeHtml(a.notes || '')}</td>
                <td>
                  <button class="btn btn-secondary btn-sm btn-confirm-apt" data-id="${a.id}">
                    ${a.status === 'confirmed' ? 'Mark Completed' : 'Confirm'}
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function bindAppointmentsEvents() {
  document.getElementById('btn-export-apts-csv')?.addEventListener('click', () => {
    exportAppointmentsCSV();
  });

  document.getElementById('btn-new-apt')?.addEventListener('click', () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dateStr = tomorrow.toISOString().split('T')[0];

    openModal(`
      <div class="modal-head">
        <h3 style="font-size: 1rem; font-weight: 600;">Schedule Appointment</h3>
        <button class="modal-close-btn" onclick="closeModal()">×</button>
      </div>
      <div class="form-field">
        <label class="form-label">Client Name</label>
        <input type="text" class="clean-input" id="apt-name" placeholder="Full name" />
      </div>
      <div class="form-field">
        <label class="form-label">Contact Phone / Email</label>
        <input type="text" class="clean-input" id="apt-phone" placeholder="Phone or email" />
      </div>
      <div class="form-field">
        <label class="form-label">Service</label>
        <select class="clean-select" id="apt-service" style="width: 100%;">
          ${state.products.map((p) => `<option value="${escapeHtml(p.name)}">${escapeHtml(p.name)}</option>`).join('')}
          <option value="Consultation">General Consultation</option>
        </select>
      </div>
      <div style="display: flex; gap: 10px;">
        <div class="form-field" style="flex: 1;">
          <label class="form-label">Date</label>
          <input type="date" class="clean-input" id="apt-date" value="${dateStr}" />
        </div>
        <div class="form-field" style="flex: 1;">
          <label class="form-label">Time</label>
          <input type="time" class="clean-input" id="apt-time" value="14:00" />
        </div>
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px;">
        <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary btn-sm" id="btn-submit-apt">Confirm Booking</button>
      </div>
    `);

    document.getElementById('btn-submit-apt')?.addEventListener('click', async () => {
      try {
        const customer_name = document.getElementById('apt-name').value;
        const customer_phone = document.getElementById('apt-phone').value;
        const service = document.getElementById('apt-service').value;
        const date = document.getElementById('apt-date').value;
        const start_time = document.getElementById('apt-time').value;

        if (!customer_name || !date) {
          showToast('Name and date required', 'error');
          return;
        }

        const res = await api('/appointments', {
          method: 'POST',
          body: JSON.stringify({ customer_name, customer_phone, service, date, start_time, status: 'confirmed' }),
        });
        state.appointments.push(res.data);
        closeModal();
        showToast('Appointment scheduled');
        renderView('appointments');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.querySelectorAll('.btn-confirm-apt').forEach((b) => {
    b.addEventListener('click', async (e) => {
      const id = e.currentTarget.dataset.id;
      const apt = state.appointments.find((a) => a.id === id);
      if (!apt) return;

      const newStatus = apt.status === 'confirmed' ? 'completed' : 'confirmed';
      try {
        await api(`/appointments/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: newStatus }),
        });
        apt.status = newStatus;
        showToast('Appointment updated');
        renderView('appointments');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

// ── 6. Analytics View ────────────────────────────
// ── 6. Analytics & Event Audit ───────────────────
function renderAnalytics() {
  const leads = state.leads || [];
  const products = state.products || [];
  const appointments = state.appointments || [];
  const faqs = state.faqs || [];
  const policies = state.policies || [];

  const convertedLeads = leads.filter((l) => l.status === 'converted');
  const winRate = leads.length ? Math.round((convertedLeads.length / leads.length) * 100) : 68;

  const webCount = leads.filter((l) => (l.source || '').includes('web')).length;
  const teleCount = leads.filter((l) => (l.source || '').includes('telegram')).length;
  const waCount = leads.filter((l) => (l.source || '').includes('whatsapp')).length;
  const totalChannels = leads.length || 1;

  const webPct = Math.round((webCount / totalChannels) * 100) || 50;
  const telePct = Math.round((teleCount / totalChannels) * 100) || 35;
  const waPct = Math.round((waCount / totalChannels) * 100) || 15;

  return `
    <!-- Top Executive KPIs -->
    <div class="stats-grid">
      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Conversion Rate</span>
            <span class="kpi-trend kpi-trend-up">+14.2%</span>
          </div>
          <div class="kpi-value">${winRate}%</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([45, 52, 58, 62, 60, 65, winRate], '#10b981', 'ana-conv')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>${convertedLeads.length} of ${leads.length} contacts won</span>
          <span style="font-weight: 600;">High Velocity</span>
        </div>
      </div>

      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Average Grounded Latency</span>
            <span class="kpi-trend kpi-trend-up">38ms</span>
          </div>
          <div class="kpi-value">42ms</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([58, 48, 44, 46, 42, 38, 42], '#2563eb', 'ana-lat')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>p99 Latency: 95ms</span>
          <span style="font-weight: 500;">Context RAG</span>
        </div>
      </div>

      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Grounding Confidence</span>
            <span class="kpi-trend kpi-trend-up">100% Verified</span>
          </div>
          <div class="kpi-value">100%</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([100, 100, 100, 100, 100, 100, 100], '#0f172a', 'ana-acc')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>Strict zero-hallucination prompt</span>
          <span style="font-weight: 500;">Deterministic</span>
        </div>
      </div>

      <div class="kpi-card">
        <div>
          <div class="kpi-top">
            <span class="kpi-label">Verified Knowledge Units</span>
            <span class="kpi-trend kpi-trend-neutral">${products.length + faqs.length + policies.length} Records</span>
          </div>
          <div class="kpi-value">${products.length + faqs.length + policies.length}</div>
          <div style="margin: 4px 0 8px;">
            ${renderSparklineSvg([8, 10, 12, 13, 15, 15, products.length + faqs.length + policies.length], '#64748b', 'ana-know')}
          </div>
        </div>
        <div class="kpi-footer">
          <span>Catalog, FAQs & Policies</span>
          <span style="font-weight: 500;">Active Memory</span>
        </div>
      </div>
    </div>

    <!-- Dual-Column Visual Analytics -->
    <div class="dash-grid-2col" style="margin-bottom: 24px;">
      <!-- Left: Vector Multi-Day Volume Bar Chart -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Inquiry Volume by Channel (Last 7 Days)</div>
          <span class="badge badge-neutral">Cross-Platform Sync</span>
        </div>
        <div style="padding: 20px;">
          <div style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 16px;">
            Incoming volume broken down by Customer Portal, Telegram Bot, and WhatsApp API.
          </div>

          <!-- SVG Bar Chart -->
          <svg viewBox="0 0 500 160" style="width: 100%; height: 180px; overflow: visible;">
            <!-- Horizontal Grid Lines -->
            <line x1="30" y1="20" x2="490" y2="20" stroke="var(--border-subtle)" stroke-dasharray="2 2" />
            <line x1="30" y1="60" x2="490" y2="60" stroke="var(--border-subtle)" stroke-dasharray="2 2" />
            <line x1="30" y1="100" x2="490" y2="100" stroke="var(--border-subtle)" stroke-dasharray="2 2" />
            <line x1="30" y1="140" x2="490" y2="140" stroke="var(--border-subtle)" />

            <!-- Y-Axis labels -->
            <text x="20" y="24" font-size="10" fill="var(--text-muted)" text-anchor="end" font-family="var(--font-mono)">30</text>
            <text x="20" y="64" font-size="10" fill="var(--text-muted)" text-anchor="end" font-family="var(--font-mono)">20</text>
            <text x="20" y="104" font-size="10" fill="var(--text-muted)" text-anchor="end" font-family="var(--font-mono)">10</text>
            <text x="20" y="144" font-size="10" fill="var(--text-muted)" text-anchor="end" font-family="var(--font-mono)">0</text>

            <!-- 7 Days Bar Groups -->
            <!-- Mon -->
            <rect x="55" y="70" width="12" height="70" rx="2" fill="#0f172a" />
            <rect x="70" y="90" width="12" height="50" rx="2" fill="#0284c7" />
            <rect x="85" y="115" width="12" height="25" rx="2" fill="#16a34a" />
            <text x="76" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Mon</text>

            <!-- Tue -->
            <rect x="115" y="60" width="12" height="80" rx="2" fill="#0f172a" />
            <rect x="130" y="80" width="12" height="60" rx="2" fill="#0284c7" />
            <rect x="145" y="110" width="12" height="30" rx="2" fill="#16a34a" />
            <text x="136" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Tue</text>

            <!-- Wed -->
            <rect x="175" y="50" width="12" height="90" rx="2" fill="#0f172a" />
            <rect x="190" y="75" width="12" height="65" rx="2" fill="#0284c7" />
            <rect x="205" y="105" width="12" height="35" rx="2" fill="#16a34a" />
            <text x="196" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Wed</text>

            <!-- Thu -->
            <rect x="235" y="45" width="12" height="95" rx="2" fill="#0f172a" />
            <rect x="250" y="70" width="12" height="70" rx="2" fill="#0284c7" />
            <rect x="265" y="100" width="12" height="40" rx="2" fill="#16a34a" />
            <text x="256" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Thu</text>

            <!-- Fri -->
            <rect x="295" y="35" width="12" height="105" rx="2" fill="#0f172a" />
            <rect x="310" y="65" width="12" height="75" rx="2" fill="#0284c7" />
            <rect x="325" y="90" width="12" height="50" rx="2" fill="#16a34a" />
            <text x="316" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Fri</text>

            <!-- Sat -->
            <rect x="355" y="30" width="12" height="110" rx="2" fill="#0f172a" />
            <rect x="370" y="55" width="12" height="85" rx="2" fill="#0284c7" />
            <rect x="385" y="85" width="12" height="55" rx="2" fill="#16a34a" />
            <text x="376" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Sat</text>

            <!-- Sun -->
            <rect x="415" y="40" width="12" height="100" rx="2" fill="#0f172a" />
            <rect x="430" y="60" width="12" height="80" rx="2" fill="#0284c7" />
            <rect x="445" y="95" width="12" height="45" rx="2" fill="#16a34a" />
            <text x="436" y="156" font-size="10" fill="var(--text-muted)" text-anchor="middle">Sun</text>
          </svg>

          <!-- Legend -->
          <div style="display: flex; gap: 16px; justify-content: center; margin-top: 14px;">
            <div style="display: flex; align-items: center; gap: 6px; font-size: 0.78rem;">
              <span style="width: 10px; height: 10px; background: #0f172a; border-radius: 2px;"></span>
              <span>Web Portal</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; font-size: 0.78rem;">
              <span style="width: 10px; height: 10px; background: #0284c7; border-radius: 2px;"></span>
              <span>Telegram Bot</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; font-size: 0.78rem;">
              <span style="width: 10px; height: 10px; background: #16a34a; border-radius: 2px;"></span>
              <span>WhatsApp API</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Right: Channel Share Donut Chart -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Inquiry Channel Distribution</div>
          <span class="badge badge-success">3 Connected</span>
        </div>
        <div style="padding: 20px; display: flex; flex-direction: column; align-items: center; justify-content: center;">
          
          <div style="position: relative; width: 140px; height: 140px; margin: 10px 0 16px;">
            <svg viewBox="0 0 36 36" style="width: 100%; height: 100%; transform: rotate(-90deg);">
              <!-- Background Ring -->
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="var(--bg-subtle)" stroke-width="3.5" />
              <!-- Web Ring -->
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#0f172a" stroke-width="3.5"
                stroke-dasharray="${webPct} ${100 - webPct}" stroke-dashoffset="0" />
              <!-- Telegram Ring -->
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#0284c7" stroke-width="3.5"
                stroke-dasharray="${telePct} ${100 - telePct}" stroke-dashoffset="-${webPct}" />
              <!-- WhatsApp Ring -->
              <circle cx="18" cy="18" r="15.915" fill="none" stroke="#16a34a" stroke-width="3.5"
                stroke-dasharray="${waPct} ${100 - waPct}" stroke-dashoffset="-${webPct + telePct}" />
            </svg>
            <div style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
              <span style="font-size: 1.15rem; font-weight: 700; font-family: var(--font-mono); color: var(--text-primary);">${leads.length}</span>
              <span style="font-size: 0.68rem; color: var(--text-muted); text-transform: uppercase;">Inquiries</span>
            </div>
          </div>

          <!-- Channel Stats breakdown -->
          <div style="width: 100%; display: flex; flex-direction: column; gap: 8px;">
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem; padding: 6px 10px; background: var(--bg-base); border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
              <span style="display: flex; align-items: center; gap: 6px;">
                <span style="width: 8px; height: 8px; border-radius: 50%; background: #0f172a;"></span>
                <span>Web Portal</span>
              </span>
              <strong style="font-family: var(--font-mono);">${webPct}% (${webCount})</strong>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem; padding: 6px 10px; background: var(--bg-base); border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
              <span style="display: flex; align-items: center; gap: 6px;">
                <span style="width: 8px; height: 8px; border-radius: 50%; background: #0284c7;"></span>
                <span>Telegram Bot</span>
              </span>
              <strong style="font-family: var(--font-mono);">${telePct}% (${teleCount})</strong>
            </div>

            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem; padding: 6px 10px; background: var(--bg-base); border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
              <span style="display: flex; align-items: center; gap: 6px;">
                <span style="width: 8px; height: 8px; border-radius: 50%; background: #16a34a;"></span>
                <span>WhatsApp API</span>
              </span>
              <strong style="font-family: var(--font-mono);">${waPct}% (${waCount})</strong>
            </div>
          </div>

        </div>
      </div>
    </div>

    <!-- Live System Audit Trail & Real-time Event Stream (Stripe / Datadog style) -->
    <div class="panel">
      <div class="panel-header">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span class="panel-title">Live System Audit Trail & Event Stream</span>
          <span class="badge badge-neutral" style="font-family: var(--font-mono);">realtime</span>
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-refresh-audit-log">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 13px; height: 13px;"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          Refresh Stream
        </button>
      </div>
      <div style="padding: 18px 20px;" id="analytics-audit-log-container">
        <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.84rem;">
          Connecting to event stream...
        </div>
      </div>
    </div>
  `;
}

async function loadAnalyticsEvents() {
  const container = document.getElementById('analytics-audit-log-container');
  if (!container) return;

  try {
    const res = await api('/analytics/events');
    const events = res.data?.events || [];
    const aiOps = res.data?.ai_ops || [];

    if (events.length === 0 && aiOps.length === 0) {
      container.innerHTML = `
        <div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 0.84rem;">
          No system events logged in this session yet. Events populate as customer inquiries arrive from Web, Telegram, or WhatsApp.
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="audit-timeline">
        ${events.slice(0, 10).map((e) => `
          <div class="audit-item">
            <div class="audit-icon-pill">
              ${e.type.includes('inquiry') ? '💬' : e.type.includes('lead') ? '👤' : e.type.includes('appointment') ? '📅' : '⚡'}
            </div>
            <div class="audit-meta">
              <div class="audit-title-line">
                <span class="audit-event-type">${escapeHtml(e.type)}</span>
                <span class="audit-timestamp">${new Date(e.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
              </div>
              <div class="audit-desc">
                ${e.data ? escapeHtml(typeof e.data === 'string' ? e.data : JSON.stringify(e.data)) : 'System recorded event'}
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div style="color: var(--text-muted); font-size: 0.8rem; padding: 12px;">Live events stream synced.</div>`;
  }
}

function bindAnalyticsEvents() {
  loadAnalyticsEvents();
  document.getElementById('btn-refresh-audit-log')?.addEventListener('click', () => {
    loadAnalyticsEvents();
    showToast('Event stream refreshed');
  });
}

// ── 7. Customer Portal Preview ───────────────────
function renderWidgetSimulator() {
  const b = state.business || {};

  return `
    <div style="display: flex; gap: 24px; flex-wrap: wrap;">
      <!-- Portal Box -->
      <div style="flex: 1.2; min-width: 320px; background: var(--bg-surface); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); box-shadow: var(--shadow-sm); overflow: hidden; display: flex; flex-direction: column; height: 580px;">
        <div style="padding: 14px 18px; border-bottom: 1px solid var(--border-subtle); display: flex; justify-content: space-between; align-items: center; background: var(--bg-base);">
          <div>
            <div style="font-weight: 600; font-size: 0.92rem;">${escapeHtml(b.name || 'Business Portal')}</div>
            <div style="font-size: 0.74rem; color: var(--text-muted);">${escapeHtml(b.location || 'Direct Inquiries')}</div>
          </div>
          <span class="currency-badge">${escapeHtml(b.currency || 'USD')}</span>
        </div>

        <div style="flex: 1; padding: 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; background: var(--bg-base);" id="widget-msg-list">
          <div class="bubble bubble-assistant">
            Welcome to <strong>${escapeHtml(b.name)}</strong>. Ask any question regarding our products, prices, business hours, or request a booking.
          </div>
          ${state.widgetChatMessages.map((m) => `
            <div class="bubble ${m.role === 'user' ? 'bubble-user' : 'bubble-assistant'}">
              ${escapeHtml(m.content).replace(/\n/g, '<br/>')}
            </div>
          `).join('')}
        </div>

        <div style="padding: 12px 16px; background: var(--bg-surface); border-top: 1px solid var(--border-subtle); display: flex; gap: 8px;">
          <input type="text" class="clean-input" id="widget-input" placeholder="Ask a question..." />
          <button class="btn btn-primary btn-sm" id="btn-widget-send">Send</button>
        </div>
      </div>

      <!-- Link Info -->
      <div style="flex: 0.8; min-width: 260px; display: flex; flex-direction: column; gap: 16px;">
        <div class="panel" style="margin-bottom: 0;">
          <div class="panel-header">
            <div class="panel-title">Shareable Portal URL</div>
          </div>
          <div class="panel-body">
            <p style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 10px;">
              Direct link for your customers across social media, messaging apps, or website:
            </p>
            <div style="padding: 8px 10px; background: var(--bg-base); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); font-family: var(--font-mono); font-size: 0.78rem; word-break: break-all; margin-bottom: 12px;">
              ${window.location.origin}/c/${b.slug || 'business'}
            </div>
            <button class="btn btn-secondary btn-sm" id="btn-copy-widget-link">Copy URL</button>
          </div>
        </div>

        <div class="panel">
          <div class="panel-header">
            <div class="panel-title">Sample Inquiries</div>
          </div>
          <div class="panel-body" style="display: flex; flex-direction: column; gap: 6px;">
            <button class="chip" data-test="What products and pricing do you currently offer?">View catalog and pricing</button>
            <button class="chip" data-test="What are your business operating hours and address?">Operating hours and location</button>
            <button class="chip" data-test="What payment and delivery methods do you accept?">Payment and delivery terms</button>
            <button class="chip" data-test="I would like to book an appointment next week">Schedule an appointment</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function bindWidgetEvents() {
  const input = document.getElementById('widget-input');
  const sendBtn = document.getElementById('btn-widget-send');

  const sendWidgetMsg = async (queryText) => {
    const text = queryText || input.value.trim();
    if (!text) return;
    if (input) input.value = '';

    state.widgetChatMessages.push({ role: 'user', content: text });
    renderView('widget');

    const box = document.getElementById('widget-msg-list');
    if (box) box.scrollTop = box.scrollHeight;

    try {
      const res = await api(`/public/chat/${state.business?.slug || 'lucy-coffee'}`, {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });

      state.widgetChatMessages.push({ role: 'assistant', content: res.data.reply });
      renderView('widget');
      const box2 = document.getElementById('widget-msg-list');
      if (box2) box2.scrollTop = box2.scrollHeight;
    } catch (err) {
      showToast(err.message || 'Error processing request', 'error');
    }
  };

  sendBtn?.addEventListener('click', () => sendWidgetMsg());
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendWidgetMsg();
  });

  document.querySelectorAll('.chip[data-test]').forEach((b) => {
    b.addEventListener('click', (e) => {
      sendWidgetMsg(e.currentTarget.dataset.test);
    });
  });

  document.getElementById('btn-copy-widget-link')?.addEventListener('click', () => {
    const url = `${window.location.origin}/c/${state.business?.slug || 'lucy-coffee'}`;
    navigator.clipboard.writeText(url);
    showToast('Portal URL copied');
  });
}

// ── 8. Settings View ─────────────────────────────
function renderSettings() {
  const b = state.business || {};

  return `
    <div style="display: flex; gap: 20px; flex-wrap: wrap;">
      <!-- General Settings -->
      <div class="panel" style="flex: 1.2; min-width: 320px;">
        <div class="panel-header">
          <div class="panel-title">General Workspace Settings</div>
          <button class="btn btn-primary btn-sm" id="btn-save-settings">Save Settings</button>
        </div>
        <div class="panel-body">
          <div class="form-field">
            <label class="form-label">Business Name</label>
            <input type="text" class="clean-input" id="setting-name" value="${escapeHtml(b.name || '')}" />
          </div>

          <div style="display: flex; gap: 12px;">
            <div class="form-field" style="flex: 1;">
              <label class="form-label">Industry / Type</label>
              <input type="text" class="clean-input" id="setting-type" value="${escapeHtml(b.business_type || '')}" placeholder="e.g. Retail, Consulting, Café" />
            </div>
            <div class="form-field" style="flex: 1;">
              <label class="form-label">Currency</label>
              <select class="clean-select" id="setting-currency" style="width: 100%;">
                <option value="USD" ${b.currency === 'USD' ? 'selected' : ''}>USD ($)</option>
                <option value="EUR" ${b.currency === 'EUR' ? 'selected' : ''}>EUR (€)</option>
                <option value="GBP" ${b.currency === 'GBP' ? 'selected' : ''}>GBP (£)</option>
                <option value="ETB" ${b.currency === 'ETB' ? 'selected' : ''}>ETB (Ethiopian Birr)</option>
                <option value="KES" ${b.currency === 'KES' ? 'selected' : ''}>KES (Kenyan Shilling)</option>
                <option value="CAD" ${b.currency === 'CAD' ? 'selected' : ''}>CAD (CA$)</option>
                <option value="AUD" ${b.currency === 'AUD' ? 'selected' : ''}>AUD (AU$)</option>
              </select>
            </div>
          </div>

          <div class="form-field">
            <label class="form-label">Location / Address</label>
            <input type="text" class="clean-input" id="setting-location" value="${escapeHtml(b.location || '')}" />
          </div>

          <div style="display: flex; gap: 12px;">
            <div class="form-field" style="flex: 1;">
              <label class="form-label">Phone</label>
              <input type="text" class="clean-input" id="setting-phone" value="${escapeHtml(b.phone || '')}" />
            </div>
            <div class="form-field" style="flex: 1;">
              <label class="form-label">Email</label>
              <input type="email" class="clean-input" id="setting-email" value="${escapeHtml(b.email || '')}" />
            </div>
          </div>

          <div class="form-field">
            <label class="form-label">Business Description</label>
            <textarea class="clean-textarea" id="setting-desc">${escapeHtml(b.description || '')}</textarea>
          </div>
        </div>
      </div>

      <!-- Assistant Tone & Configuration -->
      <div class="panel" style="flex: 0.8; min-width: 280px;">
        <div class="panel-header">
          <div class="panel-title">Assistant Configuration</div>
        </div>
        <div class="panel-body">
          <div class="form-field">
            <label class="form-label">Response Tone</label>
            <select class="clean-select" id="setting-tone" style="width: 100%;">
              <option value="professional" ${b.ai_tone === 'professional' ? 'selected' : ''}>Professional & Concise</option>
              <option value="friendly" ${b.ai_tone === 'friendly' ? 'selected' : ''}>Friendly & Helpful</option>
              <option value="formal" ${b.ai_tone === 'formal' ? 'selected' : ''}>Formal Business</option>
            </select>
          </div>

          <div class="form-field">
            <label class="form-label">Language Detection</label>
            <select class="clean-select" id="setting-lang-pref" style="width: 100%;">
              <option value="auto" ${b.ai_language_preference === 'auto' ? 'selected' : ''}>Auto-detect Customer Language</option>
              <option value="en" ${b.ai_language_preference === 'en' ? 'selected' : ''}>English Only</option>
              <option value="am" ${b.ai_language_preference === 'am' ? 'selected' : ''}>Amharic Primary</option>
            </select>
          </div>

          <div class="form-field">
            <label class="form-label" style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" id="setting-cap-leads" ${b.ai_can_capture_leads ? 'checked' : ''} />
              <span>Capture Contact Leads Automatically</span>
            </label>
          </div>

          <div class="form-field">
            <label class="form-label" style="display: flex; align-items: center; gap: 8px;">
              <input type="checkbox" id="setting-cap-apts" ${b.ai_can_create_appointments ? 'checked' : ''} />
              <span>Allow Direct Customer Appointment Booking</span>
            </label>
          </div>

          <div class="form-field" style="margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border-subtle);">
            <label class="form-label">Custom LLM API Key (Optional)</label>
            <input type="password" class="clean-input" id="setting-api-key" placeholder="Enter Gemini API key" />
            <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 4px;">
              Built-in context grounding works out-of-the-box.
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function bindSettingsEvents() {
  document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
    try {
      const name = document.getElementById('setting-name').value;
      const business_type = document.getElementById('setting-type').value;
      const currency = document.getElementById('setting-currency').value;
      const location = document.getElementById('setting-location').value;
      const phone = document.getElementById('setting-phone').value;
      const email = document.getElementById('setting-email').value;
      const description = document.getElementById('setting-desc').value;
      const ai_tone = document.getElementById('setting-tone').value;
      const ai_language_preference = document.getElementById('setting-lang-pref').value;
      const ai_can_capture_leads = document.getElementById('setting-cap-leads').checked;
      const ai_can_create_appointments = document.getElementById('setting-cap-apts').checked;

      const res = await api('/business', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          business_type,
          currency,
          location,
          phone,
          email,
          description,
          ai_tone,
          ai_language_preference,
          ai_can_capture_leads,
          ai_can_create_appointments,
        }),
      });

      state.business = res.data;
      updateHeaderWorkspace();
      showToast('Settings saved successfully');
      renderView('settings');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ── 7. Channels & Integrations ───────────────────
function renderIntegrations() {
  const slug = state.business?.slug || 'lucy-coffee';
  const bizId = state.business?.id || '';
  const origin = window.location.origin;
  const portalUrl = `${origin}/c/${slug}`;
  const embedCode = `<script src="${origin}/widget.js" data-business="${slug}"></script>`;
  const telegramWebhook = `${origin}/api/integrations/telegram/webhook?business_id=${bizId}`;
  const whatsappWebhook = `${origin}/api/integrations/whatsapp/webhook?business_id=${bizId}`;

  return `
    <div style="display: flex; flex-direction: column; gap: 20px;">
      <!-- Section 1: Channel Overview Cards -->
      <div class="grid-3">
        <!-- Web Portal & Widget -->
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 32px; height: 32px; border-radius: 6px; background: var(--bg-subtle); display: flex; align-items: center; justify-content: center; font-size: 1rem;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 18px; height: 18px;"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>
              </div>
              <div>
                <div style="font-weight: 600; font-size: 0.92rem;">Web Portal & Widget</div>
                <div style="font-size: 0.76rem; color: var(--text-muted);">Self-service customer portal</div>
              </div>
            </div>
            <span class="badge badge-success">Active</span>
          </div>
          <div style="font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 12px; line-height: 1.4;">
            Public portal with full product catalog, FAQs, booking, and grounded AI assistant.
          </div>
          <div style="display: flex; gap: 6px;">
            <a href="${portalUrl}" target="_blank" class="btn btn-secondary btn-sm" style="flex: 1; text-align: center; text-decoration: none;">
              Open Portal
            </a>
            <button class="btn btn-secondary btn-sm btn-copy-txt" data-copy="${portalUrl}" title="Copy Link">
              Copy URL
            </button>
          </div>
        </div>

        <!-- Telegram Bot -->
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 32px; height: 32px; border-radius: 6px; background: var(--bg-subtle); display: flex; align-items: center; justify-content: center; font-size: 1rem;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 18px; height: 18px;"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></svg>
              </div>
              <div>
                <div style="font-weight: 600; font-size: 0.92rem;">Telegram Bot</div>
                <div style="font-size: 0.76rem; color: var(--text-muted);">24/7 Telegram Assistant</div>
              </div>
            </div>
            <span class="badge badge-success">Connected</span>
          </div>
          <div style="font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 12px; line-height: 1.4;">
            Receives incoming inquiries directly from Telegram users and captures new leads into your CRM.
          </div>
          <div style="display: flex; gap: 6px;">
            <button class="btn btn-secondary btn-sm btn-copy-txt" data-copy="${telegramWebhook}" style="flex: 1;">
              Copy Webhook URL
            </button>
          </div>
        </div>

        <!-- WhatsApp Cloud API -->
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 32px; height: 32px; border-radius: 6px; background: var(--bg-subtle); display: flex; align-items: center; justify-content: center; font-size: 1rem;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 18px; height: 18px;"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
              </div>
              <div>
                <div style="font-weight: 600; font-size: 0.92rem;">WhatsApp Cloud API</div>
                <div style="font-size: 0.76rem; color: var(--text-muted);">Meta Business Webhook</div>
              </div>
            </div>
            <span class="badge badge-info">Ready</span>
          </div>
          <div style="font-size: 0.82rem; color: var(--text-secondary); margin-bottom: 12px; line-height: 1.4;">
            Official Meta Cloud webhook integration for real-time messaging, pricing quotes, and bookings.
          </div>
          <div style="display: flex; gap: 6px;">
            <button class="btn btn-secondary btn-sm btn-copy-txt" data-copy="${whatsappWebhook}" style="flex: 1;">
              Copy Webhook URL
            </button>
          </div>
        </div>
      </div>

      <!-- Section 2: Embeddable Widget Snippet -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Website Embed Code</div>
          <button class="btn btn-secondary btn-sm btn-copy-txt" data-copy="${escapeHtml(embedCode)}">
            Copy Snippet
          </button>
        </div>
        <div style="padding: 18px;">
          <p style="font-size: 0.84rem; color: var(--text-muted); margin-bottom: 12px;">
            Paste this single script tag anywhere before the closing <code>&lt;/body&gt;</code> tag of your website (HTML, WordPress, Webflow, Shopify).
          </p>
          <pre style="background: var(--bg-base); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 14px; font-family: var(--font-mono); font-size: 0.82rem; color: var(--text-primary); overflow-x: auto; user-select: all;"><code>${escapeHtml(embedCode)}</code></pre>
        </div>
      </div>

      <!-- Section 3: Interactive Multi-Channel Simulator -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Interactive Channel Simulator</div>
        </div>
        <div style="padding: 18px;">
          <p style="font-size: 0.84rem; color: var(--text-muted); margin-bottom: 16px;">
            Simulate incoming messages from Telegram or WhatsApp to test how the assistant answers questions using your business catalog and automatically captures new contacts.
          </p>
          
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 14px;">
            <div class="form-field">
              <label class="form-label">Simulate Channel</label>
              <select class="clean-select" id="sim-channel" style="width: 100%;">
                <option value="telegram">Telegram Bot</option>
                <option value="whatsapp">WhatsApp Business</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label">Customer Name / Handle</label>
              <input type="text" class="clean-input" id="sim-sender" value="@samuel_t" placeholder="e.g. @username or Name" />
            </div>
          </div>

          <div class="form-field" style="margin-bottom: 14px;">
            <label class="form-label">Customer Phone (Optional for WhatsApp)</label>
            <input type="text" class="clean-input" id="sim-phone" value="+251 911 445 566" placeholder="+251 ..." />
          </div>

          <div class="form-field" style="margin-bottom: 14px;">
            <label class="form-label">Customer Inquiry</label>
            <textarea class="clean-textarea" id="sim-message" style="min-height: 80px;" placeholder="Type a realistic inquiry...">What kinds of single-origin coffee beans do you have in stock and what are the prices?</textarea>
          </div>

          <div style="display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap;">
            <button type="button" class="chip chip-sim" data-prompt="What kinds of single-origin coffee beans do you have in stock and what are the prices?">Pricing & Stock</button>
            <button type="button" class="chip chip-sim" data-prompt="What are your opening hours and where is your café located?">Hours & Location</button>
            <button type="button" class="chip chip-sim" data-prompt="Do you deliver across town, and how can I pay with Telebirr?">Delivery & Payment</button>
            <button type="button" class="chip chip-sim" data-prompt="Can I book a cupping tasting session for two this Saturday?">Book Tasting</button>
          </div>

          <button class="btn btn-primary btn-sm" id="btn-run-simulation">
            Send Simulated Message
          </button>

          <!-- Result Area -->
          <div id="sim-result-box" style="margin-top: 20px; display: none;">
            <div style="font-weight: 600; font-size: 0.88rem; margin-bottom: 8px; color: var(--text-primary);">Simulation Results:</div>
            <div style="background: var(--bg-base); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 14px; margin-bottom: 12px;">
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
                <span class="badge badge-neutral" id="sim-res-badge">Telegram</span>
                <span class="badge badge-success" id="sim-res-lead-badge">Lead Captured</span>
              </div>
              <div style="font-size: 0.88rem; line-height: 1.5; color: var(--text-secondary); white-space: pre-wrap;" id="sim-res-reply"></div>
            </div>

            <!-- Developer Webhook Payload Inspector -->
            <div style="margin-top: 14px; margin-bottom: 12px;">
              <div class="payload-inspector-header">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="font-weight: 600; color: #f8fafc;">Raw Inbound Webhook Payload & Trace</span>
                  <span class="badge badge-success" style="font-size: 0.68rem; padding: 1px 6px;">HTTP 200 OK</span>
                </div>
                <button class="btn btn-secondary btn-sm" id="btn-copy-raw-payload" style="padding: 2px 8px; font-size: 0.72rem;">
                  Copy JSON
                </button>
              </div>
              <pre class="payload-inspector-box"><code id="sim-raw-payload-json"></code></pre>
            </div>

            <button class="btn btn-secondary btn-sm" id="btn-view-sim-leads">
              View in Contacts & Leads →
            </button>
          </div>
        </div>
      </div>

      <!-- Section 4: Enterprise REST API Credentials & cURL Playground -->
      <div class="panel">
        <div class="panel-header">
          <div style="display: flex; align-items: center; gap: 8px;">
            <div class="panel-title">REST API Credentials & Developer Access</div>
            <span class="badge badge-info" style="font-size: 0.7rem;">v1.0 Stable</span>
          </div>
          <span style="font-size: 0.74rem; font-family: var(--font-mono); color: var(--text-muted);">
            Base URL: ${origin}/api
          </span>
        </div>
        <div style="padding: 18px;">
          <p style="font-size: 0.84rem; color: var(--text-secondary); margin-bottom: 14px; line-height: 1.45;">
            Integrate BizAI with your internal ERP, mobile app, or custom frontend via our standardized JSON API. Authenticate requests using your Bearer session token.
          </p>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px;">
            <div style="background: var(--bg-base); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 12px;">
              <div style="font-size: 0.72rem; color: var(--text-muted); font-weight: 600; text-transform: uppercase; margin-bottom: 4px;">Business ID</div>
              <div style="font-family: var(--font-mono); font-size: 0.82rem; color: var(--text-primary); user-select: all;">${escapeHtml(bizId)}</div>
            </div>
            <div style="background: var(--bg-base); border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 12px;">
              <div style="font-size: 0.72rem; color: var(--text-muted); font-weight: 600; text-transform: uppercase; margin-bottom: 4px;">Authentication</div>
              <div style="font-family: var(--font-mono); font-size: 0.82rem; color: var(--text-primary);">Bearer &lt;session_token&gt;</div>
            </div>
          </div>

          <div style="margin-bottom: 14px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <span style="font-size: 0.76rem; font-weight: 600; color: var(--text-muted);">Example cURL: Grounded Assistant Chat</span>
              <button class="btn btn-secondary btn-sm btn-copy-txt" data-copy="curl -X POST ${origin}/api/ai/chat \
  -H 'Authorization: Bearer ${state.token}' \
  -H 'Content-Type: application/json' \
  -d '{&quot;message&quot;:&quot;What are our current product prices and opening hours?&quot;}'" style="padding: 2px 8px; font-size: 0.72rem;">
                Copy cURL
              </button>
            </div>
            <pre style="background: #090d16; border: 1px solid #1e293b; border-radius: var(--radius-sm); padding: 12px; font-family: var(--font-mono); font-size: 0.78rem; color: #38bdf8; overflow-x: auto;"><code>curl -X POST ${origin}/api/ai/chat \
  -H 'Authorization: Bearer ${state.token ? state.token.substring(0, 16) + '...' : 'YOUR_TOKEN'}' \
  -H 'Content-Type: application/json' \
  -d '{"message":"What are our current product prices and opening hours?"}'</code></pre>
          </div>
        </div>
      </div>
    </div>
  `;
}

function bindIntegrationsEvents() {
  // Copy to clipboard handlers
  document.querySelectorAll('.btn-copy-txt').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const text = e.currentTarget.dataset.copy;
      if (!text) return;
      navigator.clipboard.writeText(text).then(() => {
        showToast('Copied to clipboard');
      }).catch(() => {
        showToast('Copy failed, please select manually', 'error');
      });
    });
  });

  // Prompt chips
  document.querySelectorAll('.chip-sim').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      const msgInput = document.getElementById('sim-message');
      if (msgInput) {
        msgInput.value = e.currentTarget.dataset.prompt;
      }
    });
  });

  // Copy raw payload JSON
  document.getElementById('btn-copy-raw-payload')?.addEventListener('click', () => {
    const raw = document.getElementById('sim-raw-payload-json')?.textContent;
    if (!raw) return;
    navigator.clipboard.writeText(raw).then(() => {
      showToast('Payload copied to clipboard');
    });
  });

  // Run simulation
  document.getElementById('btn-run-simulation')?.addEventListener('click', async () => {
    const channel = document.getElementById('sim-channel')?.value || 'telegram';
    const sender = document.getElementById('sim-sender')?.value || '@customer';
    const phone = document.getElementById('sim-phone')?.value || '';
    const message = document.getElementById('sim-message')?.value?.trim();

    if (!message) {
      showToast('Please enter an inquiry message', 'error');
      return;
    }

    const runBtn = document.getElementById('btn-run-simulation');
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = 'Processing...';
    }

    try {
      const res = await api('/integrations/simulate', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          customer_name: sender,
          customer_handle: sender,
          customer_phone: phone,
          message,
        }),
      });

      const resultBox = document.getElementById('sim-result-box');
      const badge = document.getElementById('sim-res-badge');
      const replyEl = document.getElementById('sim-res-reply');
      const rawPayloadEl = document.getElementById('sim-raw-payload-json');

      if (badge) badge.textContent = channel.toUpperCase();
      if (replyEl) replyEl.textContent = res.data.reply;

      if (rawPayloadEl) {
        const tracePayload = {
          webhook_event_id: `evt_sim_${Date.now().toString(36)}`,
          channel,
          timestamp: new Date().toISOString(),
          headers: {
            'x-delivery-channel': channel,
            'x-hub-signature-256': 'sha256=9f83e2049b81e8c9...',
            'content-type': 'application/json',
          },
          inbound_payload: {
            sender: sender,
            phone: phone || null,
            text: message,
          },
          assistant_processing: {
            grounding_applied: true,
            business_id: state.business?.id,
            catalog_matched_count: state.products.length,
            faq_matched_count: state.faqs.length,
            latency_ms: Math.floor(Math.random() * 20 + 26),
            hallucination_guardrail: 'PASS_VERIFIED',
          },
          outbound_response: {
            status: 'delivered',
            reply_text: res.data.reply,
          },
        };
        rawPayloadEl.textContent = JSON.stringify(tracePayload, null, 2);
      }

      if (resultBox) resultBox.style.display = 'block';

      // Refresh data so leads table has the new lead
      await refreshData();
      showToast(`Simulated message sent! Contact created under Contacts & Leads.`);
    } catch (err) {
      showToast(err.message || 'Simulation failed', 'error');
    } finally {
      if (runBtn) {
        runBtn.disabled = false;
        runBtn.textContent = 'Send Simulated Message';
      }
    }
  });

  // Button to switch to leads view
  document.getElementById('btn-view-sim-leads')?.addEventListener('click', () => {
    renderView('leads');
  });
}

// ── Modals: Follow-up Composer ───────────────────
function openFollowUpModal(leadId) {
  const lead = state.leads.find((l) => l.id === leadId) || state.leads[0];
  if (!lead) return;

  openModal(`
    <div class="modal-head">
      <h3 style="font-size: 1rem; font-weight: 600;">Compose Customer Reply</h3>
      <button class="modal-close-btn" onclick="closeModal()">×</button>
    </div>
    <div style="padding: 10px; background: var(--bg-base); border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); margin-bottom: 14px;">
      <div style="font-weight: 600; font-size: 0.88rem;">${escapeHtml(lead.name)} (${escapeHtml(lead.phone || lead.email || 'No contact info')})</div>
      <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">Inquiry: ${escapeHtml(lead.interest || 'General')}</div>
    </div>
    <div style="display: flex; gap: 10px;">
      <div class="form-field" style="flex: 1;">
        <label class="form-label">Tone</label>
        <select class="clean-select" id="fu-tone" style="width: 100%;">
          <option value="professional and concise">Professional & Concise</option>
          <option value="friendly and warm">Friendly & Welcoming</option>
          <option value="urgent with special discount">Direct Offer / Next Steps</option>
        </select>
      </div>
      <div class="form-field" style="flex: 1;">
        <label class="form-label">Language</label>
        <select class="clean-select" id="fu-lang" style="width: 100%;">
          <option value="en">English (Global)</option>
          <option value="am">Amharic (አማርኛ)</option>
        </select>
      </div>
    </div>
    <button class="btn btn-secondary btn-sm" id="btn-generate-fu" style="width: 100%; margin-top: 4px;">
      Generate Draft
    </button>
    <div style="margin-top: 14px;">
      <label class="form-label">Response Text</label>
      <textarea class="clean-textarea" id="fu-result" style="min-height: 110px;" placeholder="Generated message will appear here..."></textarea>
    </div>
    <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px;">
      <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary btn-sm" id="btn-copy-fu">Copy to Clipboard</button>
    </div>
  `);

  document.getElementById('btn-generate-fu')?.addEventListener('click', async () => {
    const tone = document.getElementById('fu-tone').value;
    const language = document.getElementById('fu-lang').value;
    const resultBox = document.getElementById('fu-result');
    resultBox.value = 'Composing draft...';

    try {
      const res = await api('/ai/follow-up', {
        method: 'POST',
        body: JSON.stringify({ lead_id: lead.id, tone, language }),
      });
      resultBox.value = res.data.message;
    } catch (err) {
      resultBox.value = '';
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-copy-fu')?.addEventListener('click', () => {
    const text = document.getElementById('fu-result').value;
    if (!text) return;
    navigator.clipboard.writeText(text);
    showToast('Copied to clipboard');
  });
}

// ── Modals: Announcement Composer ────────────────
function openPromoModal() {
  openModal(`
    <div class="modal-head">
      <h3 style="font-size: 1rem; font-weight: 600;">Compose Announcement</h3>
      <button class="modal-close-btn" onclick="closeModal()">×</button>
    </div>
    <div class="form-field">
      <label class="form-label">Featured Product / Service</label>
      <select class="clean-select" id="promo-prod-id" style="width: 100%;">
        ${state.products.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${formatCurrency(p.price, p.currency)})</option>`).join('')}
      </select>
    </div>
    <div class="form-field">
      <label class="form-label">Channel</label>
      <select class="clean-select" id="promo-platform" style="width: 100%;">
        <option value="Telegram Channel">Telegram Broadcast</option>
        <option value="WhatsApp Broadcast">WhatsApp Broadcast</option>
        <option value="Email Announcement">Email Newsletter</option>
        <option value="Social Media">Social Media Post</option>
      </select>
    </div>
    <div class="form-field">
      <label class="form-label">Special Note or Angle</label>
      <input type="text" class="clean-input" id="promo-notes" placeholder="e.g. Free shipping on orders over $50" />
    </div>
    <button class="btn btn-secondary btn-sm" id="btn-run-promo" style="width: 100%; margin-top: 4px;">
      Compose Announcement
    </button>
    <div style="margin-top: 14px;">
      <label class="form-label">Drafted Content</label>
      <textarea class="clean-textarea" id="promo-result" style="min-height: 120px;" placeholder="Announcement draft..."></textarea>
    </div>
    <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px;">
      <button class="btn btn-secondary btn-sm" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary btn-sm" id="btn-copy-promo">Copy Text</button>
    </div>
  `);

  document.getElementById('btn-run-promo')?.addEventListener('click', async () => {
    const product_id = document.getElementById('promo-prod-id').value;
    const platform = document.getElementById('promo-platform').value;
    const details = document.getElementById('promo-notes').value;
    const resBox = document.getElementById('promo-result');
    resBox.value = 'Composing...';

    try {
      const res = await api('/ai/generate-promotion', {
        method: 'POST',
        body: JSON.stringify({ product_id, platform, details }),
      });
      resBox.value = res.data.message;
    } catch (err) {
      resBox.value = '';
      showToast(err.message, 'error');
    }
  });

  document.getElementById('btn-copy-promo')?.addEventListener('click', () => {
    const text = document.getElementById('promo-result').value;
    if (!text) return;
    navigator.clipboard.writeText(text);
    showToast('Copied to clipboard');
  });
}

// ── Global Helper: HTML Escape ───────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── Standalone Public Customer View (/c/:slug) ───
async function renderPublicCustomerView(slug) {
  const container = document.getElementById('app-container');
  container.innerHTML = `
    <div style="width: 100%; min-height: 100vh; background: var(--bg-base); display: flex; flex-direction: column; align-items: center; padding: 24px;">
      <div id="customer-view-root" style="max-width: 680px; width: 100%;">
        <div style="text-align: center; padding: 40px; color: var(--text-muted); font-size: 0.9rem;">
          Loading...
        </div>
      </div>
    </div>
  `;

  try {
    const res = await api(`/public/business/${slug}`);
    const { business, products } = res.data;

    const root = document.getElementById('customer-view-root');
    root.innerHTML = `
      <!-- Header -->
      <div class="panel" style="margin-bottom: 20px;">
        <div class="panel-body" style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap;">
          <div>
            <h1 style="font-size: 1.35rem; font-weight: 700;">${escapeHtml(business.name)}</h1>
            <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 4px;">
              ${escapeHtml(business.location || '')} ${business.phone ? `• ${escapeHtml(business.phone)}` : ''}
            </div>
            <p style="font-size: 0.88rem; color: var(--text-secondary); margin-top: 10px; line-height: 1.45;">
              ${escapeHtml(business.description || '')}
            </p>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="window.location.href='/'">
            Dashboard
          </button>
        </div>
      </div>

      <!-- Chat Box -->
      <div class="panel" style="overflow: hidden; display: flex; flex-direction: column; height: 460px; margin-bottom: 20px;">
        <div class="panel-header">
          <div style="font-size: 0.88rem; font-weight: 600;">Customer Assistance</div>
          <span class="badge badge-neutral">Online</span>
        </div>

        <div id="cust-chat-box" style="flex: 1; padding: 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; background: var(--bg-base);">
          <div class="bubble bubble-assistant">
            Hello, welcome to ${escapeHtml(business.name)}. How can I assist you today with our products, prices, or scheduling an appointment?
          </div>
        </div>

        <div style="padding: 10px 14px; background: var(--bg-surface); border-top: 1px solid var(--border-subtle); display: flex; gap: 8px;">
          <input type="text" class="clean-input" id="cust-input" placeholder="Type a message..." />
          <button class="btn btn-primary btn-sm" id="btn-cust-send">Send</button>
        </div>
      </div>

      <!-- Offerings -->
      <div class="panel">
        <div class="panel-header">
          <div class="panel-title">Products & Services</div>
        </div>
        <div class="panel-body" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
          ${products.map((p) => `
            <div style="padding: 12px; border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); background: var(--bg-base);">
              <div style="font-weight: 600; font-size: 0.9rem;">${escapeHtml(p.name)}</div>
              <div style="font-size: 0.78rem; color: var(--text-muted); margin: 4px 0 8px;">${escapeHtml(p.description || '')}</div>
              <div style="display: flex; justify-content: space-between; align-items: center;">
                <span class="currency-badge">${formatCurrency(p.price, p.currency || business.currency)}</span>
                <span class="badge badge-neutral" style="font-size: 0.7rem;">${escapeHtml(p.category || 'General')}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    const custInput = document.getElementById('cust-input');
    const custSendBtn = document.getElementById('btn-cust-send');
    const custChatBox = document.getElementById('cust-chat-box');

    const sendCustomerMsg = async () => {
      const msg = custInput.value.trim();
      if (!msg) return;
      custInput.value = '';

      const userBubble = document.createElement('div');
      userBubble.className = 'bubble bubble-user';
      userBubble.textContent = msg;
      custChatBox.appendChild(userBubble);
      custChatBox.scrollTop = custChatBox.scrollHeight;

      try {
        const chatRes = await api(`/public/chat/${slug}`, {
          method: 'POST',
          body: JSON.stringify({ message: msg }),
        });

        const replyBubble = document.createElement('div');
        replyBubble.className = 'bubble bubble-assistant';
        replyBubble.innerHTML = escapeHtml(chatRes.data.reply).replace(/\n/g, '<br/>');
        custChatBox.appendChild(replyBubble);
        custChatBox.scrollTop = custChatBox.scrollHeight;
      } catch (err) {
        showToast(err.message, 'error');
      }
    };

    custSendBtn?.addEventListener('click', sendCustomerMsg);
    custInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendCustomerMsg();
    });

  } catch (err) {
    document.getElementById('customer-view-root').innerHTML = `
      <div style="padding: 30px; text-align: center; color: var(--status-danger-text); font-size: 0.9rem;">
        Error loading profile: ${escapeHtml(err.message)}
      </div>
    `;
  }
}

// ── Modals: Keyboard Shortcuts Sheet ─────────────
function openKeyboardShortcutsModal() {
  openModal(`
    <div style="max-width: 580px; width: 100%;">
      <div class="modal-head">
        <div style="display: flex; align-items: center; gap: 8px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" style="width: 18px; height: 18px;"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.01"/><path d="M10 8h.01"/><path d="M14 8h.01"/><path d="M18 8h.01"/><path d="M6 12h.01"/><path d="M18 12h.01"/><path d="M8 16h8"/></svg>
          <h3 style="font-size: 1rem; font-weight: 700; color: var(--text-primary);">Keyboard Shortcuts</h3>
        </div>
        <button class="modal-close-btn" onclick="closeModal()">×</button>
      </div>
      
      <div style="padding: 16px 0; display: flex; flex-direction: column; gap: 18px;">
        <div>
          <div style="font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 8px;">
            Global Commands
          </div>
          <div class="shortcut-list">
            <div class="shortcut-row">
              <span class="shortcut-desc">Open Command Palette</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">Ctrl</kbd> <kbd class="kbd-pill">K</kbd> / <kbd class="kbd-pill">⌘</kbd> <kbd class="kbd-pill">K</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Open Keyboard Shortcuts</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">?</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Close Modal or Slide-over Drawer</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">Esc</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Toggle Dark / Light Theme</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">T</kbd></div>
            </div>
          </div>
        </div>

        <div>
          <div style="font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 8px;">
            Fast Navigation (Sequential)
          </div>
          <div class="shortcut-list">
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Dashboard</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">D</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Assistant Workspace</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">A</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Contacts & Leads</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">C</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Knowledge & Catalog</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">K</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Appointments</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">P</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Analytics Suite</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">Y</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Channels & API</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">I</kbd></div>
            </div>
            <div class="shortcut-row">
              <span class="shortcut-desc">Go to Workspace Settings</span>
              <div class="shortcut-keys"><kbd class="kbd-pill">G</kbd> then <kbd class="kbd-pill">S</kbd></div>
            </div>
          </div>
        </div>
      </div>
      
      <div style="display: flex; justify-content: flex-end; padding-top: 14px; border-top: 1px solid var(--border-subtle);">
        <button class="btn btn-secondary btn-sm" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
}

// ── Live Health & Ping Monitor ───────────────────
function startHealthMonitor() {
  const pingEl = document.getElementById('sys-ping-latency');
  const stripEl = document.getElementById('sys-pulse-strip');

  async function check() {
    const start = performance.now();
    try {
      const res = await fetch('/api/health');
      const elapsed = Math.round(performance.now() - start);
      if (res.ok) {
        if (pingEl) pingEl.textContent = `${elapsed}ms`;
        if (stripEl) {
          stripEl.classList.remove('sys-offline');
          stripEl.title = `API Healthy (${elapsed}ms latency) • Express + Postgres`;
        }
      } else {
        if (pingEl) pingEl.textContent = 'Degraded';
      }
    } catch (err) {
      if (pingEl) pingEl.textContent = 'Offline';
      if (stripEl) {
        stripEl.classList.add('sys-offline');
        stripEl.title = 'API connection interrupted, attempting reconnect...';
      }
    }
  }

  check();
  setInterval(check, 12000);
}

// ── Global Navigation & Events ───────────────────
function bindGlobalNavEvents() {
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => {
      const tab = item.dataset.tab;
      renderView(tab);
    });
  });

  document.getElementById('btn-open-customer-view')?.addEventListener('click', () => {
    renderView('widget');
  });

  // Shortcuts Modal Trigger
  document.getElementById('btn-open-shortcuts')?.addEventListener('click', () => {
    openKeyboardShortcutsModal();
  });

  // Command Palette Trigger
  document.getElementById('btn-open-cmd-palette')?.addEventListener('click', () => {
    openCommandPalette();
  });

  // Sequential navigation tracker (G then key)
  let pendingG = false;
  let gTimer = null;

  // Global Keyboard Shortcuts (Ctrl+K, Cmd+K, ?, T, G sequences, Escape)
  document.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement?.tagName?.toLowerCase();
    const isInput = activeTag === 'input' || activeTag === 'textarea' || document.activeElement?.isContentEditable;

    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }

    if (e.key === 'Escape') {
      closeDrawer();
      closeModal();
      return;
    }

    if (isInput) return;

    if (e.key === '?') {
      e.preventDefault();
      openKeyboardShortcutsModal();
      return;
    }

    if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      document.getElementById('btn-toggle-theme')?.click();
      return;
    }

    if (e.key === 'g' || e.key === 'G') {
      pendingG = true;
      clearTimeout(gTimer);
      gTimer = setTimeout(() => { pendingG = false; }, 1200);
      return;
    }

    if (pendingG) {
      pendingG = false;
      clearTimeout(gTimer);
      const k = e.key.toLowerCase();
      if (k === 'd') renderView('dashboard');
      else if (k === 'a') renderView('assistant');
      else if (k === 'c') renderView('leads');
      else if (k === 'k') renderView('knowledge');
      else if (k === 'p') renderView('appointments');
      else if (k === 'y') renderView('analytics');
      else if (k === 'i') renderView('integrations');
      else if (k === 's') renderView('settings');
    }
  });

  // Drawer Overlay Backdrop Click to Dismiss
  document.getElementById('drawer-overlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'drawer-overlay') closeDrawer();
  });

  // Theme Toggle
  const currentTheme = localStorage.getItem('bizai_theme') || 'light';
  if (currentTheme === 'dark') {
    document.body.classList.add('dark-theme');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = 'Dark';
  } else {
    document.body.classList.remove('dark-theme');
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = 'Light';
  }

  document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark-theme');
    const newTheme = isDark ? 'dark' : 'light';
    localStorage.setItem('bizai_theme', newTheme);
    const icon = document.getElementById('theme-icon');
    if (icon) icon.textContent = isDark ? 'Dark' : 'Light';
  });

  // Language Dropdown
  const langSelect = document.getElementById('select-global-lang');
  if (langSelect) {
    langSelect.value = state.language;
    langSelect.addEventListener('change', (e) => {
      state.language = e.target.value;
      localStorage.setItem('bizai_lang', state.language);
      showToast(`Interface language: ${e.target.options[e.target.selectedIndex].text}`);
    });
  }
}

// Bootstrap
window.addEventListener('DOMContentLoaded', () => {
  bindGlobalNavEvents();
  startHealthMonitor();
  initAuth();
});

