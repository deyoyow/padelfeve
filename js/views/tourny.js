// Live tournament session: group stage, knockout bracket, teams, options.
import { h, plural } from '../util.js';
import { ic } from '../icons.js';
import { updateSession, deleteSession, refresh } from '../store.js';
import {
  teamById, groupTable, allGroupsDone, groupsOverallRanking,
  koWinner, recomputeBracket, koFinal, roundLabel, hasDownstreamResults,
  startKnockout, podium, tournamentDecided,
} from '../engine/tournament.js';
import {
  header, bottomNav, scoreSheet, confirmSheet, promptSheet,
  stepper, settingRow, toast, shareText,
} from './components.js';

const viewState = new Map();
function vs(id) {
  if (!viewState.has(id)) viewState.set(id, { tab: 'games' });
  return viewState.get(id);
}

export function tournamentView(session) {
  const ui = vs(session.id);
  if (session.status === 'done') return tournamentPodium(session);

  const hasGroups = session.settings.format !== 'knockout';
  const tabs = [
    { id: 'games', icon: session.stage === 'knockout' ? 'bracket' : 'ball', label: session.stage === 'knockout' ? 'Bracket' : 'Matches' },
    hasGroups ? { id: 'tables', icon: 'grid', label: 'Tables' } : null,
    { id: 'teams', icon: 'users', label: 'Teams' },
    { id: 'options', icon: 'sliders', label: 'Options' },
  ].filter(Boolean);
  if (!tabs.some((t) => t.id === ui.tab)) ui.tab = 'games';

  const body =
    ui.tab === 'tables' ? tablesTab(session) :
    ui.tab === 'teams' ? teamsTab(session) :
    ui.tab === 'options' ? optionsTab(session) :
    session.stage === 'knockout' ? bracketTab(session) : groupGamesTab(session);

  const fmt = { groups: 'Groups', knockout: 'Knockout', both: 'Groups + Knockout' }[session.settings.format];
  return h('div', null,
    header(session.name, { sub: `Tournament · ${fmt}`, back: () => { location.hash = ''; } }),
    h('div', { class: 'main stack' }, body),
    bottomNav(tabs, ui.tab, (t) => { ui.tab = t; rerender(session); }));
}

function rerender() {
  refresh();
}

const tName = (session) => (id) => (id ? (teamById(session, id)?.name || '?') : null);

// ---------------------------------------------------------- group matches

function groupGamesTab(session) {
  const name = tName(session);
  const parts = [];
  for (const g of session.groups) {
    parts.push(h('div', { class: 'section-title' }, ic('grid', 15), g.name));
    for (const m of g.matches) {
      parts.push(matchRow({
        nameA: name(m.a), nameB: name(m.b),
        scoreA: m.scoreA, scoreB: m.scoreB,
        tag: `R${m.round}`,
        onTap: () => openGroupScore(session, g, m),
      }));
    }
  }
  const done = allGroupsDone(session);
  let dock = null;
  if (done && session.settings.format === 'both') {
    dock = h('button', { class: 'btn primary', onclick: () => beginKnockout(session) }, ic('bracket', 20), 'Start knockout');
  } else if (done && session.settings.format === 'groups') {
    dock = h('button', { class: 'btn primary', onclick: () => finishTournament(session) }, ic('trophy', 20), 'Finish & podium');
  }
  return [...parts, dock ? h('div', { class: 'dock' }, dock) : null];
}

function matchRow({ nameA, nameB, scoreA, scoreB, tag, onTap }) {
  const scored = scoreA != null && scoreB != null;
  const pending = !nameA || !nameB;
  return h('button', {
    class: 'match-row' + (scored ? ' scored' : '') + (pending ? ' pending-slot' : ''),
    onclick: onTap, disabled: pending,
  },
    h('div', { class: 'mt' + (scored && scoreA > scoreB ? ' win' : '') }, nameA || 'TBD'),
    h('div', { class: 'ms' }, scored ? `${scoreA} : ${scoreB}` : tag || 'vs'),
    h('div', { class: 'mt right' + (scored && scoreB > scoreA ? ' win' : '') }, nameB || 'TBD'));
}

function openGroupScore(session, g, m) {
  if (session.stage === 'knockout') { toast('Group stage is locked — knockout has started'); return; }
  const name = tName(session);
  const target = session.settings.pointsPerMatch;
  scoreSheet({
    title: `${g.name} · Round ${m.round}`,
    sub: 'Draws are allowed in the group stage.',
    nameA: name(m.a), nameB: name(m.b),
    scoreA: m.scoreA, scoreB: m.scoreB,
    mode: 'free', target: target > 0 ? target : null, allowTie: true,
    onSave: (a, b) => updateSession(session.id, (s) => {
      const match = s.groups.flatMap((gr) => gr.matches).find((x) => x.id === m.id);
      if (match) { match.scoreA = a; match.scoreB = b; }
    }),
    onClear: () => updateSession(session.id, (s) => {
      const match = s.groups.flatMap((gr) => gr.matches).find((x) => x.id === m.id);
      if (match) { match.scoreA = null; match.scoreB = null; }
    }),
  });
}

function beginKnockout(session) {
  const q = session.settings.advancePerGroup * session.groups.length;
  confirmSheet({
    title: 'Start the knockout?',
    body: `Top ${session.settings.advancePerGroup} of each group advance — ${plural(q, 'team')} in the bracket. Group results lock in.`,
    yes: 'Build bracket',
  }, () => {
    updateSession(session.id, (s) => startKnockout(s));
    toast('Bracket is live!');
  });
}

// ----------------------------------------------------------------- tables

function tablesTab(session) {
  const advance = session.settings.format === 'both' ? session.settings.advancePerGroup : 0;
  return session.groups.flatMap((g) => {
    const rows = groupTable(session, g);
    return [
      h('div', { class: 'section-title' }, ic('grid', 15), g.name),
      h('div', { class: 'card', style: { padding: '6px 10px' } },
        h('table', { class: 'gtable' },
          h('thead', null, h('tr', null,
            ...['Team', 'P', 'W', 'D', 'L', '+/-', 'Pts'].map((c) => h('th', null, c)))),
          h('tbody', null, rows.map((r) => h('tr', { class: advance && r.pos <= advance ? 'q' : '' },
            h('td', null, r.team.name),
            h('td', null, String(r.played)),
            h('td', null, String(r.w)),
            h('td', null, String(r.d)),
            h('td', null, String(r.l)),
            h('td', null, (r.diff > 0 ? '+' : '') + r.diff),
            h('td', { class: 'pts' }, String(r.pts))))))),
    ];
  }).concat(advance
    ? [h('p', { style: { color: 'var(--faint)', fontSize: '12.5px', textAlign: 'center' } },
        `Win 2 pts · draw 1 · top ${advance} (highlighted) advance`)]
    : [h('p', { style: { color: 'var(--faint)', fontSize: '12.5px', textAlign: 'center' } }, 'Win 2 pts · draw 1 · tiebreak: point difference')]);
}

// ---------------------------------------------------------------- bracket

function bracketTab(session) {
  const ko = session.ko;
  const name = tName(session);
  const decided = tournamentDecided(session);

  const cols = ko.rounds.map((round, r) =>
    h('div', { class: 'bcol' },
      h('div', { class: 'bcol-title' }, roundLabel(ko, r)),
      h('div', { class: 'bcol-matches' },
        round.map((m, i) => koCard(session, m, r, i)))));

  if (ko.thirdPlace) {
    cols.push(h('div', { class: 'bcol' },
      h('div', { class: 'bcol-title' }, 'Third place'),
      h('div', { class: 'bcol-matches' }, koCard(session, ko.thirdPlace, -1, 0))));
  }

  const champion = koWinner(koFinal(ko));
  return [
    champion
      ? h('div', { class: 'hintbar', style: { borderColor: 'color-mix(in srgb, var(--gold) 35%, transparent)', background: 'color-mix(in srgb, var(--gold) 9%, transparent)', color: 'var(--gold)' } },
          ic('trophy', 18), h('span', null, h('b', null, name(champion)), ' win the tournament!'))
      : h('div', { class: 'hintbar' }, ic('bracket', 17), h('span', null, 'Tap a match to enter its score. Winners advance automatically.')),
    h('div', { class: 'bracket' }, cols),
    decided ? h('div', { class: 'dock' },
      h('button', { class: 'btn primary', onclick: () => finishTournament(session) }, ic('trophy', 20), 'Finish & podium')) : null,
  ];
}

function koCard(session, m, r, i) {
  const name = tName(session);
  const w = koWinner(m);
  const playable = m.a && m.b && !m.bye;
  const side = (teamId, score) => {
    const cls = w ? (teamId === w ? ' win' : teamId ? ' lose' : '') : '';
    return h('div', { class: 'kside' + cls },
      h('div', { class: 'knm' + (teamId ? '' : ' tbd') }, teamId ? name(teamId) : 'TBD'),
      h('div', { class: 'ksc' }, score != null ? String(score) : ''));
  };
  return h('button', {
    class: 'card pressable komatch',
    disabled: !playable,
    onclick: () => openKoScore(session, m, r, i),
  },
    side(m.a, m.scoreA),
    side(m.b, m.scoreB),
    m.bye ? h('div', { class: 'kbye' }, 'bye — advances') : null);
}

function openKoScore(session, m, r, i) {
  const name = tName(session);
  const ko = session.ko;
  const proceed = () => {
    const target = session.settings.pointsPerMatch;
    scoreSheet({
      title: r === -1 ? 'Third place' : roundLabel(ko, r),
      sub: 'Knockout — a winner is required.',
      nameA: name(m.a), nameB: name(m.b),
      scoreA: m.scoreA, scoreB: m.scoreB,
      mode: 'free', target: target > 0 ? target : null, allowTie: false,
      onSave: (a, b) => updateSession(session.id, (s) => {
        const match = findKo(s.ko, m.id);
        if (match) { match.scoreA = a; match.scoreB = b; recomputeBracket(s.ko); }
      }),
      onClear: () => updateSession(session.id, (s) => {
        const match = findKo(s.ko, m.id);
        if (match) { match.scoreA = null; match.scoreB = null; recomputeBracket(s.ko); }
      }),
    });
  };
  if (r >= 0 && (m.scoreA != null) && hasDownstreamResults(ko, r, i)) {
    confirmSheet({
      title: 'Edit this result?',
      body: 'Later rounds already have scores that depend on it — they will be cleared.',
      yes: 'Edit anyway', danger: true,
    }, proceed);
  } else proceed();
}

function findKo(ko, id) {
  for (const round of ko.rounds) for (const m of round) if (m.id === id) return m;
  if (ko.thirdPlace && ko.thirdPlace.id === id) return ko.thirdPlace;
  return null;
}

function finishTournament(session) {
  updateSession(session.id, (s) => { s.status = 'done'; s.finishedAt = Date.now(); });
}

function shareResult(session) {
  const name = tName(session);
  const { champion, runnerUp, third } = podium(session);
  const lines = [
    champion && `🥇 ${name(champion)}`,
    runnerUp && `🥈 ${name(runnerUp)}`,
    third && `🥉 ${name(third)}`,
  ].filter(Boolean);
  shareText(`🏆 ${session.name} — final result\n\n${lines.join('\n')}\n\n— scored with PadelFeve`);
}

// ------------------------------------------------------------------ teams

function teamsTab(session) {
  return [
    h('div', { class: 'section-title' }, ic('users', 15), `Teams · ${session.teams.length}`),
    ...session.teams.map((t) => h('div', { class: 'plist-row' },
      h('div', { class: 'av' }, t.name.slice(0, 2).toUpperCase()),
      h('div', { class: 'pn' }, t.name),
      h('div', { class: 'act' },
        h('button', { 'aria-label': `Rename ${t.name}`, onclick: () => renameTeam(session, t) }, ic('pencil', 18))))),
    h('div', { class: 'hintbar' }, ic('users', 17),
      h('span', null, 'The draw is fixed once a tournament starts — for a different cast, spin up a new one.')),
  ];
}

function renameTeam(session, t) {
  promptSheet({ title: 'Rename team', value: t.name }, (name) =>
    updateSession(session.id, (s) => {
      const team = s.teams.find((x) => x.id === t.id);
      if (team) team.name = name;
    }));
}

// ---------------------------------------------------------------- options

function optionsTab(session) {
  return [
    h('div', { class: 'section-title' }, ic('sliders', 15), 'Tournament'),
    h('div', { class: 'card' },
      settingRow('Name', h('button', { class: 'btn sm', onclick: () => promptSheet({ title: 'Tournament name', value: session.name }, (name) => updateSession(session.id, (s) => { s.name = name; })) }, session.name.length > 14 ? session.name.slice(0, 13) + '…' : session.name)),
      settingRow('Score target', stepper(session.settings.pointsPerMatch, {
        min: 0, max: 99,
        onChange: (v) => updateSession(session.id, (s) => { s.settings.pointsPerMatch = v; }),
      }), 'Reminder shown when scoring · 0 = free')),
    h('div', { class: 'section-title' }, ic('trophy', 15), 'Wrap up'),
    h('div', { class: 'stack' },
      tournamentDecided(session)
        ? h('button', { class: 'btn', onclick: () => finishTournament(session) }, ic('trophy', 20), 'Finish & show podium') : null,
      h('button', {
        class: 'btn danger',
        onclick: () => confirmSheet({ title: 'Delete this tournament?', body: 'All matches and results will be lost.', yes: 'Delete', danger: true },
          () => { deleteSession(session.id); location.hash = ''; }),
      }, ic('trash', 20), 'Delete tournament')),
  ];
}

// ----------------------------------------------------------------- podium

function tournamentPodium(session) {
  const name = tName(session);
  const { champion, runnerUp, third } = podium(session);
  const medals = [['🥇', champion], ['🥈', runnerUp], ['🥉', third]].filter(([, id]) => id);
  const overall = session.groups.length && !session.ko ? groupsOverallRanking(session) : null;
  return h('div', null,
    header(session.name, { sub: 'Final result', back: () => { location.hash = ''; } }),
    h('div', { class: 'main no-nav stack' },
      h('div', { class: 'podium' },
        h('div', { class: 'cup' }, ic('trophy', 52)),
        h('h2', null, 'Champions!'),
        champion ? h('div', { class: 'champ' }, name(champion)) : null),
      ...medals.map(([medal, id], i) => h('div', { class: `stand-row p${i + 1}` },
        h('div', { class: 'rk' }, medal),
        h('div', { class: 'nm' }, name(id)),
        h('div', { class: 'pts' }, ['1st', '2nd', '3rd'][i]))),
      overall && overall.length > 3 ? h('div', { class: 'section-title' }, 'Full ranking') : null,
      ...(overall ? overall.slice(3).map((r, i) => h('div', { class: 'stand-row' },
        h('div', { class: 'rk' }, String(i + 4)),
        h('div', { class: 'nm' }, r.team.name, h('small', null, `${r.group.name} · ${r.w}W ${r.d}D ${r.l}L`)),
        h('div', { class: 'pts' }, String(r.pts), h('small', null, 'pts')))) : []),
      h('button', { class: 'btn', onclick: () => shareResult(session) }, ic('arrowR', 19), 'Share result'),
      h('div', { class: 'btn-row', style: { marginTop: '8px' } },
        h('button', { class: 'btn ghost', onclick: () => updateSession(session.id, (s) => { s.status = 'live'; }) }, 'Reopen'),
        h('button', { class: 'btn primary', onclick: () => { location.hash = ''; } }, 'Done'))));
}
