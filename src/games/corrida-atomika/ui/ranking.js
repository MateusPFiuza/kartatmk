// Ranking: localStorage by default. Optional Supabase integration (see docs/RANKING.md): only enabled when the page defines
// window.CORRIDA_ATOMIKA_CONFIG = { supabaseUrl, supabaseAnonKey, getAccessToken: async () => '<user JWT>' }.
// The anon (publishable) key is public by design; the service key must never be in the front end.
const KEY = 'corrida-atomika:ranking:v1';
const MAX_LOCAL = 50;

export const compareEntries = (a, b) => (b.points - a.points) || (a.time - b.time);

export function readLocal(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((e) => e && typeof e.points === 'number' && typeof e.time === 'number') : [];
  } catch { return []; }
}

export function saveLocal(entry, storage = globalThis.localStorage) {
  const list = readLocal(storage);
  list.push(entry);
  list.sort(compareEntries);
  try { storage.setItem(KEY, JSON.stringify(list.slice(0, MAX_LOCAL))); return true; } catch { return false; }
}

export const topLocal = (n = 10, storage) => readLocal(storage).sort(compareEntries).slice(0, n);

function remoteConfig() {
  const c = globalThis.CORRIDA_ATOMIKA_CONFIG;
  return c && c.supabaseUrl && c.supabaseAnonKey ? c : null;
}
export const remoteEnabled = () => !!remoteConfig();
// a slow event network must not leave the ranking screen spinning: give up after a few seconds (the UI falls back to local)
const timeout = (ms = 6000) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);

export async function saveRemote(entry) {
  const c = remoteConfig();
  if (!c || typeof c.getAccessToken !== 'function') return false;
  const token = await c.getAccessToken();
  if (!token) return false;
  const res = await fetch(`${c.supabaseUrl}/rest/v1/corrida_atomika_results`, {
    method: 'POST',
    headers: { apikey: c.supabaseAnonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    signal: timeout(),
    body: JSON.stringify({ display_name: entry.name, team: entry.team ?? null, character_id: entry.charId,
      total_points: entry.points, total_time_ms: Math.round(entry.time * 1000) }),
  });
  return res.ok;
}

export async function topRemote(n = 10) {
  const c = remoteConfig();
  if (!c) return null;
  const res = await fetch(`${c.supabaseUrl}/rest/v1/rpc/corrida_atomika_top10`, {
    method: 'POST', headers: { apikey: c.supabaseAnonKey, 'Content-Type': 'application/json' }, body: '{}', signal: timeout() });
  if (!res.ok) return null;
  return (await res.json()).slice(0, n).map((r) => ({ name: r.display_name, team: r.team, charId: r.character_id, points: r.total_points,
    time: r.total_time_ms / 1000, date: r.created_at }));
}
