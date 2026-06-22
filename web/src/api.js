// Tiny fetch wrapper for the PTW backend.
// Resolves the API base in this order:
//   1. VITE_API_URL env var (explicit override)
//   2. GitHub Codespaces: swap the "-5173" port in the forwarded host for "-4000"
//   3. Local dev default
function resolveBase() {
  if (import.meta.env?.VITE_API_URL) return import.meta.env.VITE_API_URL;
  if (typeof window !== 'undefined') {
    const { host, protocol } = window.location;
    // e.g. name-5173.app.github.dev -> name-4000.app.github.dev
    if (host.includes('.app.github.dev') && host.includes('-5173')) {
      return `${protocol}//${host.replace('-5173', '-4000')}`;
    }
  }
  return 'http://localhost:4000';
}
const BASE = resolveBase();

function authHeaders() {
  const token = localStorage.getItem('ptw_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(options.headers || {}) },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.status === 204 ? null : res.json();
}

export const api = {
  login: (employee_id, password) =>
    request('/api/auth/login', { method: 'POST', body: JSON.stringify({ employee_id, password }) }),
  listPermits: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    return request(`/api/ptw${qs ? `?${qs}` : ''}`);
  },
  summary: () => request('/api/ptw/summary'),
  permit: (id) => request(`/api/ptw/${id}`),
  setStatus: (id, status, reason) =>
    request(`/api/ptw/${id}/status`, { method: 'PUT', body: JSON.stringify({ status, reason }) }),
  approve: (id, method = 'pin') =>
    request(`/api/ptw/${id}/approve`, { method: 'PUT', body: JSON.stringify({ method }) }),
};
