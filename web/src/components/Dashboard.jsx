import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import StatusBadge from './StatusBadge.jsx';
import NewPermitModal from './NewPermitModal.jsx';

const STATUS_FILTERS = ['live', 'suspended', 'applied', 'approved', 'closed', 'cancelled'];

function Counter({ label, value, active, onClick, accent }) {
  return (
    <button onClick={onClick} style={{
      flex: 1, minWidth: 120, textAlign: 'left', cursor: 'pointer',
      border: active ? `2px solid ${accent}` : '1px solid #e5e7eb',
      borderRadius: 12, padding: '14px 16px', background: '#fff',
    }}>
      <div style={{ fontSize: 28, fontWeight: 700, color: accent }}>{value ?? 0}</div>
      <div style={{ fontSize: 13, color: '#6b7280', textTransform: 'capitalize' }}>{label}</div>
    </button>
  );
}

const ACCENT = {
  live: '#047857', suspended: '#b45309', applied: '#1d4ed8',
  approved: '#15803d', closed: '#374151', cancelled: '#b91c1c',
};

export default function Dashboard() {
  const [summary, setSummary] = useState({});
  const [permits, setPermits] = useState([]);
  const [active, setActive] = useState(['live', 'suspended', 'applied']); // default focus
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [showNew, setShowNew] = useState(false);

  async function load() {
    setLoading(true); setError(null);
    try {
      const [s, list] = await Promise.all([
        api.summary(),
        api.listPermits({ status: active.join(','), q }),
      ]);
      setSummary(s); setPermits(list);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [active.join(','), q]);

  function toggle(status) {
    setActive((cur) => cur.includes(status) ? cur.filter((s) => s !== status) : [...cur, status]);
  }

  async function changeStatus(p, status) {
    const reason = status === 'suspended' || status === 'cancelled'
      ? window.prompt(`Reason for ${status}?`) || '' : '';
    try { await api.setStatus(p.id, status, reason); await load(); }
    catch (e) { alert(e.message); }
  }

  const total = useMemo(() => Object.values(summary).reduce((a, b) => a + b, 0), [summary]);

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 1100, margin: '0 auto', padding: 24 }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 style={{ margin: 0 }}>Permit to Work — Control Dashboard</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: '#6b7280' }}>{total} master permits</span>
          <button onClick={() => setShowNew(true)} style={{
            padding: '9px 16px', borderRadius: 9, border: 'none',
            background: '#1d4ed8', color: '#fff', fontWeight: 600, cursor: 'pointer',
          }}>+ New Permit</button>
          <button onClick={() => { localStorage.removeItem('ptw_token'); window.location.reload(); }}
            style={{ padding: '9px 12px', borderRadius: 9, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
            Sign out
          </button>
        </div>
      </header>

      {showNew && (
        <NewPermitModal
          onClose={() => setShowNew(false)}
          onCreated={() => { setShowNew(false); load(); }}
        />
      )}

      {/* Status counters double as filters */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '18px 0' }}>
        {STATUS_FILTERS.map((s) => (
          <Counter key={s} label={s} value={summary[s]} accent={ACCENT[s]}
            active={active.includes(s)} onClick={() => toggle(s)} />
        ))}
      </div>

      <input
        placeholder="Search description, equipment or permit no…"
        value={q} onChange={(e) => setQ(e.target.value)}
        style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #d1d5db', marginBottom: 16 }}
      />

      {error && <div style={{ color: '#b91c1c', marginBottom: 12 }}>Error: {error}</div>}
      {loading && <div style={{ color: '#6b7280' }}>Loading…</div>}

      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 12, overflow: 'hidden' }}>
        <thead>
          <tr style={{ textAlign: 'left', background: '#f9fafb', color: '#374151', fontSize: 13 }}>
            <th style={th}>Permit</th><th style={th}>Description</th><th style={th}>Receiver</th>
            <th style={th}>Window</th><th style={th}>Status</th><th style={th}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {permits.map((p) => (
            <tr key={p.id} style={{ borderTop: '1px solid #f1f5f9' }}>
              <td style={td}><strong>{p.permit_number}</strong></td>
              <td style={td}>{p.work_description}<div style={{ color: '#9ca3af', fontSize: 12 }}>{p.equipment}</div></td>
              <td style={td}>{p.receiver_name || '—'}</td>
              <td style={td}>{fmt(p.planned_start)} → {fmt(p.planned_end)}</td>
              <td style={td}><StatusBadge status={p.status} /></td>
              <td style={td}>
                {p.status === 'applied' && <Action onClick={() => changeStatus(p, 'approved')}>Approve</Action>}
                {p.status === 'approved' && <Action onClick={() => changeStatus(p, 'live')}>Start</Action>}
                {p.status === 'live' && <>
                  <Action onClick={() => changeStatus(p, 'suspended')}>Suspend</Action>
                  <Action onClick={() => changeStatus(p, 'closed')}>Close</Action>
                </>}
                {p.status === 'suspended' && <Action onClick={() => changeStatus(p, 'live')}>Resume</Action>}
              </td>
            </tr>
          ))}
          {!loading && permits.length === 0 && (
            <tr><td style={td} colSpan={6}>No permits match the current filters.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const th = { padding: '10px 14px', fontWeight: 600 };
const td = { padding: '12px 14px', verticalAlign: 'top', fontSize: 14 };
const fmt = (d) => d ? new Date(d).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

function Action({ children, onClick }) {
  return (
    <button onClick={onClick} style={{
      marginRight: 6, padding: '4px 10px', fontSize: 12, borderRadius: 8,
      border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer',
    }}>{children}</button>
  );
}
