import React from 'react';

/* ==========================================================================
   BUTTONS
   Variants: 'primary' | 'dark' | 'outline' | 'ghost'
   Shapes: 'pill' | 'rounded' | 'circle'
   Sizes: 'sm' | 'md' | 'lg'
   ========================================================================== */
export const Button = ({
  variant = 'primary',
  shape = 'pill',
  size = 'md',
  icon = null,
  iconRight = null,
  children,
  className = '',
  disabled = false,
  ...props
}) => {
  const variantClass = `ss-btn-${variant}`;
  const shapeClass = shape === 'circle' ? 'ss-btn-circle' : shape === 'pill' ? (size === 'sm' ? 'ss-btn-pill-sm' : 'ss-btn-pill') : '';
  const sizeClass = size === 'sm' && shape !== 'circle' ? 'ss-btn-sm' : size === 'lg' ? 'ss-btn-lg' : '';

  return (
    <button
      className={`ss-btn ${variantClass} ${shapeClass} ${sizeClass} ${className}`}
      disabled={disabled}
      {...props}
    >
      {icon && <span className="ss-btn-icon-left">{icon}</span>}
      {children}
      {iconRight && <span className="ss-btn-icon-right">{iconRight}</span>}
    </button>
  );
};

/* Split Action Badge Button (e.g., "$0 owed | Review & Pay") */
export const SplitBadgeButton = ({
  label,
  actionText,
  onClick,
  variant = 'success',
  className = '',
  ...props
}) => (
  <button className={`ss-badge-split-btn ss-badge-${variant} ${className}`} onClick={onClick} {...props}>
    <span>{label}</span>
    {actionText && <span className="ss-badge-split-action">{actionText}</span>}
  </button>
);

/* ==========================================================================
   INPUTS & SEARCH
   ========================================================================== */
export const Input = ({
  label,
  required = false,
  error = null,
  hint = null,
  className = '',
  ...props
}) => (
  <div className="ss-form-group">
    {label && (
      <label className="ss-form-label">
        {label} {required && <span className="req">*</span>}
      </label>
    )}
    <input className={`ss-form-input ${error ? 'has-error' : ''} ${className}`} {...props} />
    {hint && <span className="ss-form-hint">{hint}</span>}
    {error && <span className="ss-form-error">{error}</span>}
  </div>
);

export const SearchInput = ({
  placeholder = 'Search...',
  shortcut = 'Ctrl K',
  value,
  onChange,
  onShortcutPress,
  className = '',
  ...props
}) => (
  <div className={`ss-header-search ${className}`}>
    <span className="ss-search-icon">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
    </span>
    <input
      type="text"
      className="ss-search-input"
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      {...props}
    />
    {shortcut && <kbd className="ss-search-kbd">{shortcut}</kbd>}
  </div>
);

/* ==========================================================================
   METRIC / STAT CARD
   Tints: 'blue' | 'orange' | 'red' | 'green' | 'amber' | 'purple'
   ========================================================================== */
export const MetricCard = ({
  label,
  value,
  trend = null,
  trendPositive = true,
  icon,
  tint = 'blue',
  className = '',
  ...props
}) => {
  const tintStyles = {
    blue: { bg: '#EFF6FF', text: '#2563EB' },
    orange: { bg: '#FFF7ED', text: '#EA580C' },
    red: { bg: '#FEF2F2', text: '#EF4444' },
    green: { bg: '#F0FDF4', text: '#16A34A' },
    amber: { bg: '#FFFBEB', text: '#D97706' },
    purple: { bg: '#FAF5FF', text: '#9333EA' },
  };

  const currentTint = tintStyles[tint] || tintStyles.blue;

  return (
    <div className={`ss-metric-card ${className}`} {...props}>
      {icon && (
        <div className="ss-metric-icon-box" style={{ background: currentTint.bg, color: currentTint.text }}>
          {icon}
        </div>
      )}
      <div style={{ flex: 1 }}>
        <div className="ss-metric-label">{label}</div>
        <div className="ss-metric-value">{value}</div>
        {trend && (
          <div className="ss-metric-trend" style={{ color: trendPositive ? 'var(--ss-accent-green)' : 'var(--ss-accent-red)' }}>
            {trendPositive ? '↑' : '↓'} {trend}
          </div>
        )}
      </div>
    </div>
  );
};

/* ==========================================================================
   TABS & SEGMENTED CONTROLS
   ========================================================================== */
export const Tabs = ({
  tabs = [],
  activeTab,
  onChange,
  className = '',
}) => (
  <nav className={`ss-tabs-nav ${className}`}>
    {tabs.map((tab) => {
      const id = typeof tab === 'string' ? tab : tab.id;
      const label = typeof tab === 'string' ? tab : tab.label;
      const icon = typeof tab === 'object' ? tab.icon : null;
      const isActive = activeTab === id;

      return (
        <button
          key={id}
          type="button"
          className={`ss-tab-item ${isActive ? 'active' : ''}`}
          onClick={() => onChange(id)}
        >
          {icon && <span style={{ marginRight: '6px' }}>{icon}</span>}
          {label}
        </button>
      );
    })}
  </nav>
);

export const SegmentedControl = ({
  options = [],
  value,
  onChange,
  className = '',
}) => (
  <div className={`ss-segmented-control ${className}`}>
    {options.map((opt) => {
      const optVal = typeof opt === 'string' ? opt : opt.value;
      const label = typeof opt === 'string' ? opt : opt.label;
      const count = typeof opt === 'object' ? opt.count : undefined;
      const color = typeof opt === 'object' ? opt.color : undefined;
      const isActive = value === optVal;

      return (
        <button
          key={optVal}
          type="button"
          className={`ss-segmented-btn ${isActive ? 'active' : ''}`}
          style={color ? { color } : {}}
          onClick={() => onChange(optVal)}
        >
          <span>{label}</span>
          {count !== undefined && <span className="ss-segmented-count">{count}</span>}
        </button>
      );
    })}
  </div>
);

/* ==========================================================================
   CARDS & FEATURE CALLOUTS
   ========================================================================== */
export const Card = ({
  children,
  className = '',
  style = {},
  ...props
}) => (
  <div
    style={{
      background: '#FFFFFF',
      border: '1px solid var(--ss-border-subtle)',
      borderRadius: 'var(--ss-radius-xl)',
      padding: '24px',
      boxShadow: 'var(--ss-shadow-card)',
      ...style,
    }}
    className={className}
    {...props}
  >
    {children}
  </div>
);

export const FeatureGradientCard = ({
  title,
  description,
  badge = 'New',
  badgeIcon = '📢',
  ctaText = 'Learn More →',
  onCtaClick,
  variant = 'ads', // 'ads' (blue/indigo) | 'wallet' (royal blue)
  children,
  className = '',
}) => (
  <div className={`ss-banner-card ${variant} ${className}`}>
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {badgeIcon && (
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {badgeIcon}
            </div>
          )}
          {badge && <span className="ss-card-badge">{badge}</span>}
        </div>
      </div>
      <h3 style={{ fontSize: '17px', fontWeight: 700, marginBottom: '6px' }}>{title}</h3>
      <p style={{ fontSize: '12.5px', opacity: 0.9, lineHeight: 1.4, marginBottom: '14px' }}>{description}</p>
      {children}
    </div>
    {ctaText && (
      <Button variant="outline" shape="pill" onClick={onCtaClick} style={{ background: '#FFFFFF', color: '#0F172A', width: '100%', marginTop: '16px' }}>
        {ctaText}
      </Button>
    )}
  </div>
);

/* ==========================================================================
   EMPTY STATE
   ========================================================================== */
export const EmptyState = ({
  icon = '📁',
  title = 'No items found',
  description = 'Get started by creating your first entry.',
  actionText = null,
  onAction = null,
  actionIcon = null,
  secondaryAction = null,
  className = '',
}) => (
  <div className={`ss-empty-state ${className}`}>
    <div className="ss-empty-icon-circle">
      {icon}
    </div>
    <h3 className="ss-empty-title">{title}</h3>
    <p className="ss-empty-description">{description}</p>
    <div style={{ display: 'flex', gap: '10px' }}>
      {actionText && (
        <Button variant="primary" shape="pill" onClick={onAction} icon={actionIcon}>
          {actionText}
        </Button>
      )}
      {secondaryAction}
    </div>
  </div>
);

/* ==========================================================================
   CHIP / PILL FILTER TAG
   ========================================================================== */
export const FilterChip = ({
  label,
  dotColor = null,
  isActive = false,
  onToggle,
  onRemove = null,
  className = '',
}) => (
  <button
    type="button"
    className={`ss-chip ${className}`}
    onClick={onToggle}
    style={{
      background: isActive ? '#EFF6FF' : '#F8FAFC',
      color: isActive ? '#1D4ED8' : 'var(--ss-text-muted)',
      border: isActive ? '1px solid #BFDBFE' : '1px solid #E2E8F0',
    }}
  >
    {dotColor && <span className="ss-chip-dot" style={{ background: dotColor }} />}
    <span>{label}</span>
    {onRemove && (
      <span
        className="ss-chip-remove"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
      >
        ×
      </span>
    )}
  </button>
);
