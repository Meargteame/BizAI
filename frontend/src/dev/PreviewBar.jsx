import React from 'react';
import { endPreview } from '../lib/preview';

/** Reminds the developer that nothing on the page is real. */
export default function PreviewBar() {
  return (
    <div style={{ position: 'fixed', left: '50%', bottom: 14, transform: 'translateX(-50%)', zIndex: 50, display: 'flex', alignItems: 'center', gap: 12, padding: '6px 6px 6px 16px', borderRadius: 99, background: '#0c1226', border: '1px solid #3d5bd0', color: '#dbe4ff', font: '500 13.5px Inter Tight, system-ui, sans-serif', whiteSpace: 'nowrap', boxShadow: '0 8px 30px rgba(0,0,0,.5)' }}>
      Preview with sample data
      <button type="button" onClick={endPreview} style={{ minHeight: 32, padding: '0 14px', borderRadius: 99, border: 0, background: '#2450f5', color: '#fff', font: 'inherit', cursor: 'pointer' }}>Exit</button>
    </div>
  );
}
