import React, { useState } from 'react';
import { api } from './api.js';
import Dashboard from './components/Dashboard.jsx';

export default function App() {
  const [authed, setAuthed] = useState(!!localStorage.getItem('ptw_token'));
  const [form, setForm] = useState({ employee_id: 'E-1001', password: 'demo1234' });
  const [error, setError] = useState(null);

  async function login(e) {
    e.preventDefault();
    setError(null);
    try {
      const { token } = await api.login(form.employee_id, form.password);
      localStorage.setItem('ptw_token', token);
      setAuthed(true);
    } catch (err) { setError(err.message); }
  }

  if (authed) return <Dashboard />;

  return (
    <div style={{ fontFamily: 'system-ui', display: 'grid', placeItems: 'center', height: '100vh' }}>
      <form onSubmit={login} style={{ width: 320, display: 'grid', gap: 12 }}>
        <h2>PTW Sign in</h2>
        <input value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
          placeholder="Employee ID" style={inp} />
        <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })}
          placeholder="Password" style={inp} />
        {error && <div style={{ color: '#b91c1c' }}>{error}</div>}
        <button style={{ ...inp, background: '#1d4ed8', color: '#fff', cursor: 'pointer' }}>Sign in</button>
      </form>
    </div>
  );
}

const inp = { padding: '10px 12px', borderRadius: 8, border: '1px solid #d1d5db' };
