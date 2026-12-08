import { SUPABASE_CONFIG } from './config.js';
import { INITIAL_MATCHES } from './seed-data.js';

const LOCAL_MATCHES_KEY = 'foosball_matches_v1';
const LOCAL_SB_SETTINGS_KEY = 'foosball_supabase_settings_v1';

export function getActiveSupabaseConfig() {
  if (SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey) {
    return {
      url: SUPABASE_CONFIG.url.replace(/\/+$/, ''),
      anonKey: SUPABASE_CONFIG.anonKey.trim(),
      source: 'config',
    };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_SB_SETTINGS_KEY) || 'null');
    if (saved && saved.url && saved.anonKey) {
      return {
        url: saved.url.replace(/\/+$/, ''),
        anonKey: saved.anonKey.trim(),
        source: 'localStorage',
      };
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

export function saveLocalSupabaseConfig(url, anonKey) {
  const cleanUrl = (url || '').trim().replace(/\/+$/, '');
  const cleanKey = (anonKey || '').trim();
  if (!cleanUrl || !cleanKey) {
    localStorage.removeItem(LOCAL_SB_SETTINGS_KEY);
    return;
  }
  localStorage.setItem(
    LOCAL_SB_SETTINGS_KEY,
    JSON.stringify({ url: cleanUrl, anonKey: cleanKey })
  );
}

function readLocalMatches() {
  try {
    const raw = localStorage.getItem(LOCAL_MATCHES_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_MATCHES_KEY, JSON.stringify(INITIAL_MATCHES));
      return [...INITIAL_MATCHES];
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // fallback to seed
  }
  return [...INITIAL_MATCHES];
}

function writeLocalMatches(matches) {
  localStorage.setItem(LOCAL_MATCHES_KEY, JSON.stringify(matches));
}

async function supabaseFetch(config, path, options = {}) {
  const isJwtKey = config.anonKey.startsWith('eyJ');
  const headers = {
    apikey: config.anonKey,
    ...(isJwtKey ? { Authorization: `Bearer ${config.anonKey}` } : {}),
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const response = await fetch(`${config.url}/rest/v1/${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Supabase HTTP ${response.status}: ${text || response.statusText}`);
  }

  if (response.status === 204) {
    return null;
  }
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }
  return null;
}

export async function loadMatches() {
  const config = getActiveSupabaseConfig();
  if (!config) {
    return {
      mode: 'local',
      matches: readLocalMatches(),
    };
  }

  const data = await supabaseFetch(
    config,
    'matches?select=id,winner,played_at,created_at&order=played_at.asc,created_at.asc',
    { method: 'GET' }
  );

  return {
    mode: 'supabase',
    matches: Array.isArray(data) ? data : [],
  };
}

export async function addMatch(winner, playedAt) {
  const config = getActiveSupabaseConfig();
  const payload = {
    winner,
    played_at: playedAt,
  };

  if (!config) {
    const matches = readLocalMatches();
    const created = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      winner,
      played_at: playedAt,
      created_at: new Date().toISOString(),
    };
    matches.push(created);
    writeLocalMatches(matches);
    return created;
  }

  const rows = await supabaseFetch(config, 'matches', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload),
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

export async function deleteMatch(id) {
  const config = getActiveSupabaseConfig();
  if (!config) {
    const matches = readLocalMatches().filter((m) => m.id !== id);
    writeLocalMatches(matches);
    return;
  }

  await supabaseFetch(config, `matches?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function testSupabaseConnection(url, anonKey) {
  const cleanConfig = {
    url: url.trim().replace(/\/+$/, ''),
    anonKey: anonKey.trim(),
  };
  await supabaseFetch(cleanConfig, 'matches?select=id&limit=1', { method: 'GET' });
  return true;
}

export function resetLocalSeedData() {
  writeLocalMatches([...INITIAL_MATCHES]);
  return [...INITIAL_MATCHES];
}
