// Central state with localStorage persistence and a single change event.
import { uid } from './util.js';

const KEY = 'padelfeve.v1';
const listeners = new Set();

let state = load();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.sessions)) return parsed;
    }
  } catch { /* corrupted storage — start fresh */ }
  return { sessions: [] };
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* quota/private mode */ }
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Re-render without touching storage (pure UI state changed).
export function refresh() {
  listeners.forEach((fn) => fn(state));
}

function emit() {
  persist();
  refresh();
}

// Another tab or the installed PWA wrote new state — adopt it instead of
// clobbering it with our stale snapshot on the next save.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  state = load();
  refresh();
});

export function getState() { return state; }

export function getSession(id) {
  return state.sessions.find((s) => s.id === id) || null;
}

export function addSession(session) {
  session.id = session.id || uid();
  session.createdAt = Date.now();
  session.status = 'live';
  state.sessions.unshift(session);
  emit();
  return session;
}

// All mutations flow through here so persistence + re-render stay in sync.
export function updateSession(id, mutator) {
  const s = getSession(id);
  if (!s) return;
  mutator(s);
  emit();
}

export function deleteSession(id) {
  state.sessions = state.sessions.filter((s) => s.id !== id);
  emit();
}
