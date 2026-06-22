// Tiny fetch wrapper for the PTW backend.
// Default: same-origin relative URLs, proxied to the backend by the Vite dev
// server (see vite.config.js). This works locally and in GitHub Codespaces
// without exposing the backend port. Override with VITE_API_URL in production.
const BASE = import.meta.env?.VITE_API_URL || '';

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
  apply: (payload) =>
    request('/api/ptw/apply', { method: 'POST', body: JSON.stringify(payload) }),
  setStatus: (id, status, reason) =>
    request(`/api/ptw/${id}/status`, { method: 'PUT', body: JSON.stringify({ status, reason }) }),
  approve: (id, method = 'pin') =>
    request(`/api/ptw/${id}/approve`, { method: 'PUT', body: JSON.stringify({ method }) }),
  me: () => request('/api/auth/me'),
};
