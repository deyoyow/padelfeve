// Home: hero, new-game modes, resumable and finished sessions.
import { h, fmtDate, plural, onLongPress } from '../util.js';
import { ic } from '../icons.js';
import { getState, deleteSession } from '../store.js';
import { confirmSheet } from './components.js';

const MODE_META = {
  americano: { label: 'Americano', icon: 'shuffle', cls: '', desc: 'Solo points · partners rotate every round' },
  mexicano: { label: 'Mexicano', icon: 'zap', cls: 'mx', desc: 'Winners rise — matchups follow the standings' },
  tournament: { label: 'Tournament', icon: 'trophy', cls: 'to', desc: 'Teams · groups, knockout, or both' },
};

function sessionSub(s) {
  if (s.type === 'tournament') {
    const stage = s.status === 'done' ? 'finished' : s.stage === 'groups' ? 'group stage' : 'knockout';
    return `${plural(s.teams.length, 'team')} · ${stage} · ${fmtDate(s.createdAt)}`;
  }
  const played = s.rounds.filter((r) => r.matches.every((m) => m.scoreA != null)).length;
  const state = s.status === 'done' ? 'finished' : `round ${Math.min(s.rounds.length, s.settings.plannedRounds)}/${s.settings.plannedRounds}`;
  const entity = s.settings.partnerMode === 'fixed' ? 'team' : 'player';
  return `${plural(s.players.length, entity)} · ${state} · ${fmtDate(s.createdAt)}${s.status === 'done' ? '' : ` · ${played} played`}`;
}

function sessionRow(s) {
  const meta = MODE_META[s.type];
  const row = h('button', { class: 'card pressable session-row', onclick: () => { location.hash = `#/s/${s.id}`; } },
    h('div', { class: `mode-card ${meta.cls}`, style: { width: 'auto' } },
      h('div', { class: 'mc-ic' }, ic(meta.icon, 24))),
    h('div', { class: 'sr-tx' },
      h('b', null, s.name),
      h('span', null, sessionSub(s))),
    ic('chevR', 20));
  onLongPress(row, () =>
    confirmSheet({ title: `Delete “${s.name}”?`, body: 'This removes the session and all its scores.', yes: 'Delete', danger: true },
      () => deleteSession(s.id)));
  return row;
}

export function homeView() {
  const { sessions } = getState();
  const live = sessions.filter((s) => s.status === 'live');
  const done = sessions.filter((s) => s.status === 'done');

  return h('div', null,
    h('div', { class: 'main no-nav safe-top stack' },
      h('div', { class: 'hero' },
        h('div', { class: 'mark' }, ic('flame', 46)),
        h('h1', null, 'Padel', h('em', null, 'Feve')),
        h('p', null, 'Scoring, americanos & tournaments')),

      h('div', { class: 'section-title' }, 'New game'),
      ...Object.entries(MODE_META).map(([mode, meta]) =>
        h('button', { class: 'card pressable', onclick: () => { location.hash = `#/new/${mode}`; } },
          h('div', { class: `mode-card ${meta.cls}` },
            h('div', { class: 'mc-ic' }, ic(meta.icon, 26)),
            h('div', { class: 'mc-tx' },
              h('b', null, meta.label),
              h('span', null, meta.desc)),
            ic('chevR', 20)))),

      live.length ? h('div', { class: 'section-title' }, ic('play', 15), 'In progress') : null,
      ...live.map(sessionRow),

      done.length ? h('div', { class: 'section-title' }, ic('trophy', 15), 'Finished') : null,
      ...done.map(sessionRow),

      h('p', { style: { textAlign: 'center', color: 'var(--faint)', fontSize: '12.5px', paddingTop: '10px' } },
        'Tip: long-press a session to delete it'),
    ));
}
