// Offline-first sync layer for the field app.
//
// - Active PTWs/clearances are cached so screens render without a connection.
// - Mutations (Take 5, gas logs, confined-space entries) are appended to an
//   outbox queue and POSTed when connectivity returns.
//
// Uses AsyncStorage for persistence and NetInfo for connectivity.

import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';

const BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000';
const OUTBOX_KEY = 'ptw_outbox';
const CACHE_KEY = 'ptw_cache';

async function token() {
  return (await AsyncStorage.getItem('ptw_token')) || '';
}

// ---- read-side cache -------------------------------------------------
export async function cachePermits(permits) {
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ permits, at: Date.now() }));
}
export async function getCachedPermits() {
  const raw = await AsyncStorage.getItem(CACHE_KEY);
  return raw ? JSON.parse(raw).permits : [];
}

// ---- write-side outbox ----------------------------------------------
async function readOutbox() {
  const raw = await AsyncStorage.getItem(OUTBOX_KEY);
  return raw ? JSON.parse(raw) : [];
}
async function writeOutbox(items) {
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
}

/**
 * Queue a mutation. Returns immediately so the UI stays responsive offline.
 * Attempts an immediate flush if we appear to be online.
 */
export async function enqueue(path, body, method = 'POST') {
  const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, path, body, method };
  const outbox = await readOutbox();
  outbox.push(item);
  await writeOutbox(outbox);
  flush().catch(() => {});           // fire-and-forget
  return item.id;
}

/** Try to POST everything in the outbox. Keeps items that fail to send. */
export async function flush() {
  const state = await NetInfo.fetch();
  if (!state.isConnected) return { sent: 0, pending: (await readOutbox()).length };

  const outbox = await readOutbox();
  const remaining = [];
  let sent = 0;
  const bearer = await token();

  for (const item of outbox) {
    try {
      const res = await fetch(`${BASE}${item.path}`, {
        method: item.method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify(item.body),
      });
      if (res.ok) sent += 1;
      else remaining.push(item);     // server rejected — retry later
    } catch {
      remaining.push(item);          // network blip — retry later
    }
  }
  await writeOutbox(remaining);
  return { sent, pending: remaining.length };
}

/** Auto-flush whenever connectivity is restored. Call once at app start. */
export function startAutoSync() {
  return NetInfo.addEventListener((state) => {
    if (state.isConnected) flush().catch(() => {});
  });
}

export async function pendingCount() {
  return (await readOutbox()).length;
}
