import React from 'react';

const COLORS = {
  applied:   { bg: '#e7eefc', fg: '#1d4ed8', label: 'Applied' },
  approved:  { bg: '#e6f6ec', fg: '#15803d', label: 'Approved' },
  live:      { bg: '#d1fae5', fg: '#047857', label: 'Live' },
  suspended: { bg: '#fef3c7', fg: '#b45309', label: 'Suspended' },
  closed:    { bg: '#e5e7eb', fg: '#374151', label: 'Closed' },
  cancelled: { bg: '#fee2e2', fg: '#b91c1c', label: 'Cancelled' },
};

export default function StatusBadge({ status }) {
  const c = COLORS[status] || COLORS.closed;
  return (
    <span style={{
      background: c.bg, color: c.fg, padding: '2px 10px', borderRadius: 999,
      fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4,
    }}>
      {status === 'live' && <span style={{ marginRight: 5 }}>●</span>}
      {c.label}
    </span>
  );
}
