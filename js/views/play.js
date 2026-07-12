// Live Americano / Mexicano session: rounds & scoring, standings, players
// (late joiners welcome), options. Tabs live in a bottom nav.
import { h, plural, vibrate } from '../util.js';
import { ic } from '../icons.js';
import { updateSession, deleteSession, refresh } from '../store.js';
import {
  activePlayers, maxCourts, matchDone, roundComplete, currentRound, playStats,
  appendNextRound, reshuffleCurrentRound, standings, averagePoints, addLatePlayer,
  partnerMode, groupCounts,
} from '../engine/americano.js';
import {
  header, bottomNav, scoreSheet, confirmSheet, promptSheet, openSheet,
  stepper, settingRow, toast, segmented, shareText,
} from './components.js';

// Per-session UI state that survives re-renders.
const viewState = new Map();
function vs(id) {
  if (!viewState.has(id)) viewState.set(id, { tab: 'play', round: null });
  return viewState.get(id);
}

const nameOf = (session) => (id) => session.players.find((p) => p.id === id)?.name || '?';

export function playView(session) {
  const ui = vs(session.id);
  if (session.status === 'done') return podiumView(session);

  const tabs = [
    { id: 'play', icon: 'ball', label: 'Play' },
    { id: 'standings', icon: 'podium', label: 'Standings' },
    { id: 'players', icon: 'users', label: 'Players' },
    { id: 'options', icon: 'sliders', label: 'Options' },
  ];
  const body =
    ui.tab === 'standings' ? standingsTab(session) :
    ui.tab === 'players' ? playersTab(session) :
    ui.tab === 'options' ? optionsTab(session) :
    playTab(session, ui);

  const pmLabel = { mixed: ' · mixed pairs', fixed: ' · fixed teams' }[partnerMode(session)] || '';
  return h('div', null,
    header(session.name, {
      sub: `${session.type === 'mexicano' ? 'Mexicano' : 'Americano'}${pmLabel} · ${session.settings.scoringMode === 'split' ? 'split' : 'first to'} ${session.settings.pointsPerMatch} pts`,
      back: () => { location.hash = ''; },
    }),
    h('div', { class: 'main stack' }, body),
    bottomNav(tabs, ui.tab, (t) => { ui.tab = t; rerender(session); }),
  );
}

// Force a re-render without a data change.
function rerender() {
  refresh();
}

// ------------------------------------------------------------------- play

function playTab(session, ui) {
  const name = nameOf(session);
  if (!session.rounds.length) {
    return h('div', { class: 'empty' }, ic('users', 34),
      `Not enough active ${partnerMode(session) === 'fixed' ? 'teams' : 'players'} to build a round — you need ${minimumLabel(session)}.`,
      h('div', { style: { marginTop: '14px' } },
        h('button', { class: 'btn', onclick: () => { ui.tab = 'players'; rerender(session); } }, 'Manage players')));
  }

  const viewingN = ui.round ?? session.rounds.length;
  const round = session.rounds[viewingN - 1];
  const isCurrent = viewingN === session.rounds.length;
  const done = roundComplete(round);
  const planned = session.settings.plannedRounds;
  const scoredCount = round.matches.filter(matchDone).length;

  const roundNav = session.rounds.length > 1
    ? h('div', { class: 'round-nav' },
        session.rounds.map((r) =>
          h('button', {
            class: (r.n === viewingN ? 'on' : '') + (roundComplete(r) ? ' done' : ''),
            onclick: () => { ui.round = r.n === session.rounds.length ? null : r.n; rerender(session); },
          }, `R${r.n}`)))
    : null;

  const courts = round.matches.map((m) => courtCard(session, round, m));

  const restRow = round.resting.length
    ? h('div', { class: 'card rest-card' }, ic('clock', 20),
        h('div', { class: 'rest-names' }, 'Resting: ', h('b', null, round.resting.map(name).join(', '))))
    : null;

  // Bottom call-to-action for the current round.
  let dock = null;
  if (isCurrent) {
    if (!done) {
      dock = h('button', { class: 'btn', disabled: true }, `${scoredCount}/${round.matches.length} matches scored`);
    } else if (session.rounds.length < planned) {
      dock = h('button', { class: 'btn primary', onclick: () => nextRound(session, ui) }, `Start round ${session.rounds.length + 1}`, ic('arrowR', 20));
    } else {
      dock = h('div', { class: 'btn-row' },
        h('button', { class: 'btn', onclick: () => addRounds(session, ui) }, ic('plus', 19), 'Add round'),
        h('button', { class: 'btn primary', onclick: () => finishSession(session) }, ic('trophy', 19), 'Finish'));
    }
  }

  return [
    h('div', { class: 'round-bar' },
      h('div', { class: 'rb-title' }, `Round ${viewingN}`, h('small', null, `of ${Math.max(planned, session.rounds.length)}`)),
      isCurrent ? h('button', { class: 'hdr-btn', 'aria-label': 'Reshuffle round', onclick: () => reshuffle(session) }, ic('shuffle', 20)) : null),
    roundNav,
    !isCurrent ? h('div', { class: 'hintbar' }, ic('pencil', 17), h('span', null, 'Past round — tap a match to correct its score.')) : null,
    ...courts,
    restRow,
    dock ? h('div', { class: 'dock' }, dock) : null,
  ];
}

function courtCard(session, round, m) {
  const name = nameOf(session);
  const scored = matchDone(m);
  const aWin = scored && m.scoreA > m.scoreB;
  const bWin = scored && m.scoreB > m.scoreA;
  return h('button', {
    class: 'card pressable court' + (scored ? ' scored' : ''),
    onclick: () => openScore(session, m),
  },
    h('div', { class: 'ct-head' },
      h('div', { class: 'ct-name' }, `Court ${m.court}`),
      scored ? h('span', { class: 'winner-mark' }, ic('check', 18)) : h('span', { class: 'badge grey' }, 'tap to score')),
    h('div', { class: 'ct-body' },
      h('div', { class: 'team' }, m.a.map((id) => h('span', { class: 'tp' + (aWin ? ' winner-mark' : '') }, name(id)))),
      scored
        ? h('div', { class: 'score-pill' }, String(m.scoreA), h('span', { class: 'sep' }, ':'), String(m.scoreB))
        : h('div', { class: 'score-pill empty' }, '– : –'),
      h('div', { class: 'team right' }, m.b.map((id) => h('span', { class: 'tp' + (bWin ? ' winner-mark' : '') }, name(id))))));
}

function openScore(session, m) {
  const name = nameOf(session);
  const { scoringMode, pointsPerMatch } = session.settings;
  // A match keeps the target it was scored to, so changing "points per
  // match" mid-session never blocks or rewrites old results.
  const target = m.target ?? (matchDone(m)
    ? (scoringMode === 'split' ? m.scoreA + m.scoreB : Math.max(m.scoreA, m.scoreB))
    : pointsPerMatch);
  scoreSheet({
    title: `Court ${m.court}`,
    sub: scoringMode === 'split' ? `Every point counts — the two scores add up to ${target}.` : `First team to ${target} wins.`,
    nameA: m.a.map(name).join(' & '),
    nameB: m.b.map(name).join(' & '),
    scoreA: m.scoreA, scoreB: m.scoreB,
    mode: scoringMode === 'split' ? 'split' : 'race',
    target,
    onSave: (a, b) => updateSession(session.id, (s) => {
      const match = findMatch(s, m.id);
      if (match) { match.scoreA = a; match.scoreB = b; match.target = target; }
    }),
    onClear: () => updateSession(session.id, (s) => {
      const match = findMatch(s, m.id);
      if (match) { match.scoreA = null; match.scoreB = null; match.target = null; }
    }),
  });
}

function findMatch(session, id) {
  for (const r of session.rounds) for (const m of r.matches) if (m.id === id) return m;
  return null;
}

// Human description of the minimum roster this session needs on court.
function minimumLabel(session) {
  const mode = partnerMode(session);
  if (mode === 'fixed') return '2 teams';
  if (mode === 'mixed') return '2 players in each group';
  return '4 players';
}

// Would the session still be able to field a round without `p` active?
function canBench(session, p) {
  if (!p.active) return true;
  const act = activePlayers(session).filter((x) => x.id !== p.id);
  const mode = partnerMode(session);
  if (mode === 'fixed') return act.length >= 2;
  if (mode === 'mixed') {
    return act.filter((x) => x.group === 'a').length >= 2 &&
           act.filter((x) => x.group === 'b').length >= 2;
  }
  return act.length >= 4;
}

function nextRound(session, ui) {
  let round = null;
  updateSession(session.id, (s) => { round = appendNextRound(s); });
  if (!round) { toast(`You need at least ${minimumLabel(session)}`); return; }
  ui.round = null;
  vibrate(10);
  window.scrollTo(0, 0);
}

function addRounds(session, ui) {
  updateSession(session.id, (s) => {
    s.settings.plannedRounds = Math.max(s.settings.plannedRounds, s.rounds.length) + 1;
    if (roundComplete(currentRound(s))) appendNextRound(s);
  });
  ui.round = null;
  toast('Round added');
}

function reshuffle(session) {
  const round = currentRound(session);
  const hasScores = round.matches.some(matchDone);
  const go = () => {
    updateSession(session.id, (s) => { reshuffleCurrentRound(s); });
    toast('Round reshuffled');
    vibrate(10);
  };
  if (hasScores) {
    confirmSheet({
      title: 'Reshuffle this round?',
      body: 'Scores already entered in this round will be cleared.',
      yes: 'Reshuffle', danger: true,
    }, go);
  } else go();
}

function finishSession(session) {
  confirmSheet({
    title: 'Finish session?',
    body: 'Standings become final and the podium is revealed.',
    yes: 'Finish',
  }, () => updateSession(session.id, (s) => { s.status = 'done'; s.finishedAt = Date.now(); }));
}

// -------------------------------------------------------------- standings

function standingsTab(session) {
  const rows = standings(session);
  const playedAny = rows.some((r) => r.played > 0);
  if (!playedAny) return h('div', { class: 'empty' }, ic('podium', 34), 'Standings appear after the first scored match.');
  return [
    h('div', { class: 'section-title' }, ic('podium', 15), 'Leaderboard'),
    ...rows.map((r) => standRow(r)),
    h('button', { class: 'btn', onclick: () => shareStandings(session) }, ic('arrowR', 19), 'Share standings'),
    h('p', { style: { color: 'var(--faint)', fontSize: '12.5px', textAlign: 'center' } },
      'Ranked by points, then point difference, then wins.'),
  ];
}

function shareStandings(session) {
  const rows = standings(session);
  const played = session.rounds.filter(roundComplete).length;
  const medal = (rk) => (rk === 1 ? '🥇' : rk === 2 ? '🥈' : rk === 3 ? '🥉' : ` ${rk}.`);
  const lines = rows.map((r) =>
    `${medal(r.rank)} ${r.player.name} — ${r.points} pts (${r.wins}W, ${r.diff > 0 ? '+' : ''}${r.diff})`);
  shareText(`🎾 ${session.name}\n${session.status === 'done' ? 'Final standings' : `Standings after ${played} round${played === 1 ? '' : 's'}`}\n\n${lines.join('\n')}\n\n— scored with PadelFeve`);
}

function standRow(r) {
  return h('div', { class: `stand-row p${r.rank}` + (r.player.active ? '' : ' inactive') },
    h('div', { class: 'rk' }, String(r.rank)),
    h('div', { class: 'nm' }, r.player.name,
      h('small', null, `${plural(r.played, 'game')} · ${r.wins}W ${r.draws ? r.draws + 'D ' : ''}${r.losses}L${r.player.active ? '' : ' · sitting out'}`)),
    h('div', { class: 'pts' }, String(r.points), h('small', null, 'pts')));
}

// ---------------------------------------------------------------- players

function playersTab(session) {
  const stats = playStats(session);
  const mode = partnerMode(session);
  const entity = mode === 'fixed' ? 'Teams' : 'Players';
  return [
    h('div', { class: 'section-title' }, ic('users', 15), `${entity} · ${activePlayers(session).length} active`),
    ...session.players.map((p) => {
      const st = stats[p.id];
      return h('div', { class: 'plist-row' + (p.active ? '' : ' off') + (mode === 'mixed' ? ` grp-${p.group}` : '') },
        h('div', { class: 'av' }, mode === 'mixed' ? h('span', { class: 'gdot' }) : null, initials(p.name)),
        h('div', { class: 'pn' }, p.name,
          h('small', null,
            `${st.points} pts · ${plural(st.played, 'game')}` +
            (mode === 'mixed' && p.group ? ` · ${(session.settings.groupNames || { a: 'Group A', b: 'Group B' })[p.group]}` : '') +
            (p.joinedRound > 1 ? ` · joined R${p.joinedRound}` : '') +
            (p.active ? '' : ' · sitting out'))),
        h('div', { class: 'act' },
          h('button', { 'aria-label': `Rename ${p.name}`, onclick: () => renamePlayer(session, p) }, ic('pencil', 18)),
          h('button', { 'aria-label': p.active ? `Pause ${p.name}` : `Bring back ${p.name}`, onclick: () => togglePlayer(session, p) }, ic(p.active ? 'clock' : 'play', 18)),
          st.played === 0
            ? h('button', { 'aria-label': `Remove ${p.name}`, onclick: () => removePlayer(session, p) }, ic('trash', 18))
            : null));
    }),
    h('button', { class: 'btn', onclick: () => lateJoinSheet(session) }, ic('userPlus', 20), mode === 'fixed' ? 'Add team' : 'Add player'),
    h('div', { class: 'hintbar' }, ic('clock', 17),
      h('span', null, 'Late arrivals join from the next round. To slot them in immediately, reshuffle the current round.')),
  ];
}

const initials = (name) => name.split(/\s+/).filter((w) => /\w/.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function renamePlayer(session, p) {
  promptSheet({ title: 'Rename player', value: p.name }, (name) =>
    updateSession(session.id, (s) => {
      const pl = s.players.find((x) => x.id === p.id);
      if (pl) pl.name = name;
    }));
}

function togglePlayer(session, p) {
  const wasActive = p.active; // the store mutates in place — capture first
  if (!canBench(session, p)) { toast(`You need ${minimumLabel(session)}`); return; }
  updateSession(session.id, (s) => {
    const pl = s.players.find((x) => x.id === p.id);
    if (pl) pl.active = !pl.active;
  });
  toast(wasActive ? `${p.name} sits out from next round` : `${p.name} is back in`);
}

function removePlayer(session, p) {
  if (!canBench(session, p)) {
    toast(`Add a replacement first — you need ${minimumLabel(session)}`);
    return;
  }
  const round = currentRound(session);
  const inMatch = !!round && round.matches.some((m) => [...m.a, ...m.b].includes(p.id));
  if (inMatch && round.matches.some(matchDone)) {
    toast('This round already has scores — reshuffle it first');
    return;
  }
  confirmSheet({ title: `Remove ${p.name}?`, body: 'They have not played yet, so nothing is lost.', yes: 'Remove', danger: true },
    () => updateSession(session.id, (s) => {
      s.players = s.players.filter((x) => x.id !== p.id);
      const r = currentRound(s);
      if (!r) return;
      r.resting = r.resting.filter((id) => id !== p.id);
      // If they held a court spot in the unplayed current round, rebuild it.
      if (inMatch) reshuffleCurrentRound(s);
    }));
}

function lateJoinSheet(session) {
  const mode = partnerMode(session);
  openSheet((sheet, close) => {
    const avg = averagePoints(session);
    let startMode = 'zero';
    let group = null;
    if (mode === 'mixed') {
      const { a, b } = groupCounts(session);
      group = a <= b ? 'a' : 'b'; // default to the smaller group
    }
    const entity = mode === 'fixed' ? 'team' : 'player';
    const input = h('input', {
      class: 'input',
      placeholder: mode === 'fixed' ? 'Team name (e.g. Ana & Ben)…' : 'Player name…',
      maxlength: 24, autocapitalize: 'words',
    });
    const startSeg = segmented([
      { value: 'zero', label: 'Start at 0' },
      { value: 'avg', label: `Start at ${avg} (avg)` },
    ], startMode, (v) => { startMode = v; });
    const gn = session.settings.groupNames || { a: 'Group A', b: 'Group B' };
    const groupSeg = mode === 'mixed'
      ? segmented([
          { value: 'a', label: gn.a },
          { value: 'b', label: gn.b },
        ], group, (v) => { group = v; })
      : null;
    const add = () => {
      const name = input.value.trim();
      if (!name) return;
      if (session.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) { toast('That name is already in'); return; }
      close();
      updateSession(session.id, (s) => { addLatePlayer(s, name, startMode === 'avg' ? avg : 0, group); });
      toast(`${name} joins from round ${session.rounds.length + 1}`);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
    sheet.append(
      h('h3', null, `Add ${entity}`),
      h('p', { class: 'sheet-sub' }, 'Joining late? Give them the average score so they still race for the podium.'),
      h('div', { class: 'stack', style: { marginTop: '14px' } }, input, groupSeg, avg > 0 ? startSeg : null),
      h('div', { class: 'btn-row', style: { marginTop: '14px' } },
        h('button', { class: 'btn ghost', onclick: close }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: add }, `Add ${entity}`)));
    setTimeout(() => input.focus(), 80);
  });
}

// ---------------------------------------------------------------- options

function optionsTab(session) {
  const mc = Math.max(1, maxCourts(session));
  return [
    h('div', { class: 'section-title' }, ic('sliders', 15), 'Session'),
    h('div', { class: 'card' },
      settingRow('Name', h('button', { class: 'btn sm', onclick: () => renameSession(session) }, session.name.length > 14 ? session.name.slice(0, 13) + '…' : session.name)),
      settingRow('Planned rounds', stepper(session.settings.plannedRounds, {
        min: Math.max(1, session.rounds.length), max: 50,
        onChange: (v) => updateSession(session.id, (s) => { s.settings.plannedRounds = v; }),
      }), 'Extend or shorten the session'),
      settingRow('Courts', stepper(Math.min(session.settings.courts, mc), {
        min: 1, max: mc,
        onChange: (v) => updateSession(session.id, (s) => { s.settings.courts = v; }),
      }), 'Applies from the next round'),
      settingRow('Points per match', stepper(session.settings.pointsPerMatch, {
        min: 4, max: 99,
        onChange: (v) => updateSession(session.id, (s) => { s.settings.pointsPerMatch = v; }),
      }), 'Applies to matches scored from now on')),

    h('div', { class: 'section-title' }, ic('trophy', 15), 'Wrap up'),
    h('div', { class: 'stack' },
      h('button', { class: 'btn', onclick: () => finishSession(session) }, ic('trophy', 20), 'Finish & show podium'),
      h('button', { class: 'btn danger', onclick: () => confirmSheet({ title: 'Delete this session?', body: 'All rounds and scores will be lost.', yes: 'Delete', danger: true }, () => { deleteSession(session.id); location.hash = ''; }) }, ic('trash', 20), 'Delete session')),
  ];
}

function renameSession(session) {
  promptSheet({ title: 'Session name', value: session.name }, (name) =>
    updateSession(session.id, (s) => { s.name = name; }));
}

// ----------------------------------------------------------------- podium

function podiumView(session) {
  const rows = standings(session);
  const top = rows.slice(0, 3);
  const medals = ['🥇', '🥈', '🥉'];
  return h('div', null,
    header(session.name, { sub: 'Final standings', back: () => { location.hash = ''; } }),
    h('div', { class: 'main no-nav stack' },
      h('div', { class: 'podium' },
        h('div', { class: 'cup' }, ic('trophy', 52)),
        h('h2', null, 'Final whistle!'),
        top[0] ? h('div', { class: 'champ' }, `${top[0].player.name} takes it`) : null),
      ...top.map((r, i) => h('div', { class: `stand-row p${i + 1}` },
        h('div', { class: 'rk' }, medals[i]),
        h('div', { class: 'nm' }, r.player.name, h('small', null, `${r.wins}W · ${plural(r.played, 'game')}`)),
        h('div', { class: 'pts' }, String(r.points), h('small', null, 'pts')))),
      rows.length > 3 ? h('div', { class: 'section-title' }, 'The rest') : null,
      ...rows.slice(3).map((r) => standRow(r)),
      h('button', { class: 'btn', onclick: () => shareStandings(session) }, ic('arrowR', 19), 'Share results'),
      h('div', { class: 'btn-row', style: { marginTop: '8px' } },
        h('button', { class: 'btn ghost', onclick: () => updateSession(session.id, (s) => { s.status = 'live'; }) }, 'Reopen'),
        h('button', { class: 'btn primary', onclick: () => { location.hash = ''; } }, 'Done'))));
}
