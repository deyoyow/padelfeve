// Group stage + knockout bracket engine for tournament sessions.
//
// Session shape:
// {
//   type: 'tournament',
//   settings: { format: 'groups'|'knockout'|'both', groupCount, advancePerGroup, thirdPlace, pointsPerMatch },
//   teams:  [{ id, name, players }],
//   groups: [{ id, name, teamIds, matches: [{ id, round, a, b, scoreA, scoreB }] }],
//   stage:  'groups' | 'knockout' | 'done',
//   ko:     { rounds: [[koMatch]], thirdPlace: koMatch|null } | null
// }
// koMatch: { id, a: teamId|null, b: teamId|null, scoreA, scoreB, bye }
import { uid } from '../util.js';

export const GROUP_NAMES = 'ABCDEFGHIJKL'.split('');
const WIN_PTS = 2, DRAW_PTS = 1;

export function teamById(session, id) {
  return session.teams.find((t) => t.id === id) || null;
}

// ---------------------------------------------------------------- groups ---

// Snake-seed teams (entry order = seeding) into `count` groups.
export function buildGroups(teams, count) {
  const groups = Array.from({ length: count }, (_, i) => ({
    id: uid(), name: `Group ${GROUP_NAMES[i] || i + 1}`, teamIds: [], matches: [],
  }));
  teams.forEach((team, i) => {
    const lap = Math.floor(i / count);
    const idx = lap % 2 === 0 ? i % count : count - 1 - (i % count);
    groups[idx].teamIds.push(team.id);
  });
  for (const g of groups) g.matches = roundRobin(g.teamIds);
  return groups;
}

// Circle-method round robin; every team meets every other team once.
function roundRobin(teamIds) {
  const t = teamIds.slice();
  if (t.length % 2) t.push(null);
  const n = t.length;
  const matches = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a != null && b != null) {
        matches.push({ id: uid(), round: r + 1, a: r % 2 ? b : a, b: r % 2 ? a : b, scoreA: null, scoreB: null });
      }
    }
    t.splice(1, 0, t.pop());
  }
  return matches;
}

// League table for one group. Win 2 / draw 1 / loss 0; ties broken by
// point difference, then points scored.
export function groupTable(session, group) {
  const rows = group.teamIds.map((id) => ({
    team: teamById(session, id), played: 0, w: 0, d: 0, l: 0, pf: 0, pa: 0, pts: 0,
  }));
  const rowOf = (id) => rows.find((r) => r.team && r.team.id === id);
  for (const m of group.matches) {
    if (m.scoreA == null || m.scoreB == null) continue;
    const ra = rowOf(m.a), rb = rowOf(m.b);
    if (!ra || !rb) continue;
    ra.played++; rb.played++;
    ra.pf += m.scoreA; ra.pa += m.scoreB;
    rb.pf += m.scoreB; rb.pa += m.scoreA;
    if (m.scoreA > m.scoreB) { ra.w++; rb.l++; ra.pts += WIN_PTS; }
    else if (m.scoreB > m.scoreA) { rb.w++; ra.l++; rb.pts += WIN_PTS; }
    else { ra.d++; rb.d++; ra.pts += DRAW_PTS; rb.pts += DRAW_PTS; }
  }
  rows.forEach((r) => { r.diff = r.pf - r.pa; });
  rows.sort((a, b) => b.pts - a.pts || b.diff - a.diff || b.pf - a.pf || a.team.name.localeCompare(b.team.name));
  rows.forEach((r, i) => { r.pos = i + 1; });
  return rows;
}

export function allGroupsDone(session) {
  return session.groups.length > 0 &&
    session.groups.every((g) => g.matches.every((m) => m.scoreA != null && m.scoreB != null));
}

// Cross-group comparisons must be per-match: unequal group sizes mean
// unequal match counts, so raw totals would favour the bigger group.
const perMatch = (row, key) => (row.played ? row[key] / row.played : 0);
const crossGroupCompare = (a, b) =>
  perMatch(b, 'pts') - perMatch(a, 'pts') ||
  perMatch(b, 'diff') - perMatch(a, 'diff') ||
  perMatch(b, 'pf') - perMatch(a, 'pf');

// Final cross-group ranking when the tournament is groups-only.
export function groupsOverallRanking(session) {
  const rows = [];
  for (const g of session.groups) {
    for (const r of groupTable(session, g)) rows.push({ ...r, group: g });
  }
  rows.sort((a, b) => a.pos - b.pos || crossGroupCompare(a, b));
  return rows;
}

// -------------------------------------------------------------- knockout ---

// Standard bracket seed order, e.g. size 8 -> [1,8,4,5,2,7,3,6].
export function seedPositions(size) {
  let arr = [1];
  while (arr.length < size) {
    const m = arr.length * 2 + 1;
    const out = [];
    for (const s of arr) out.push(s, m - s);
    arr = out;
  }
  return arr;
}

export function bracketSize(n) {
  return 2 ** Math.ceil(Math.log2(Math.max(2, n)));
}

// seeds: teamIds ranked strongest first. Byes go to the top seeds.
export function buildKnockout(seeds, { thirdPlace = false } = {}) {
  const size = bracketSize(seeds.length);
  const pos = seedPositions(size);
  const first = [];
  for (let i = 0; i < size; i += 2) {
    const a = pos[i] <= seeds.length ? seeds[pos[i] - 1] : null;
    const b = pos[i + 1] <= seeds.length ? seeds[pos[i + 1] - 1] : null;
    first.push({ id: uid(), a, b, scoreA: null, scoreB: null, bye: !(a && b) });
  }
  const rounds = [first];
  for (let m = size / 4; m >= 1; m = Math.floor(m / 2)) {
    rounds.push(Array.from({ length: m }, () => ({ id: uid(), a: null, b: null, scoreA: null, scoreB: null, bye: false })));
    if (m === 1) break;
  }
  const ko = {
    rounds,
    thirdPlace: thirdPlace && size >= 4
      ? { id: uid(), a: null, b: null, scoreA: null, scoreB: null, bye: false }
      : null,
  };
  recomputeBracket(ko);
  return ko;
}

export function koWinner(m) {
  if (!m) return null;
  // Only a genuine first-round bye is a walkover. In later rounds an empty
  // slot means "feeder match not decided yet", never an auto-advance.
  if (m.bye) return m.a || m.b;
  if (!m.a || !m.b) return null;
  if (m.scoreA == null || m.scoreB == null) return null;
  if (m.scoreA === m.scoreB) return null; // KO ties are invalid; UI prevents them
  return m.scoreA > m.scoreB ? m.a : m.b;
}

export function koLoser(m) {
  const w = koWinner(m);
  if (!w || m.bye) return null;
  return w === m.a ? m.b : m.a;
}

// Re-derive every later-round slot from earlier results. Editing an early
// match therefore cleanly resets anything that depended on it.
export function recomputeBracket(ko) {
  const { rounds } = ko;
  for (let r = 1; r < rounds.length; r++) {
    for (let i = 0; i < rounds[r].length; i++) {
      const m = rounds[r][i];
      const wa = koWinner(rounds[r - 1][i * 2]);
      const wb = koWinner(rounds[r - 1][i * 2 + 1]);
      if (m.a !== wa || m.b !== wb) { m.scoreA = null; m.scoreB = null; }
      m.a = wa; m.b = wb;
    }
  }
  if (ko.thirdPlace && rounds.length >= 2) {
    const semis = rounds[rounds.length - 2];
    const la = koLoser(semis[0]), lb = koLoser(semis[1]);
    const tp = ko.thirdPlace;
    if (tp.a !== la || tp.b !== lb) { tp.scoreA = null; tp.scoreB = null; }
    tp.a = la; tp.b = lb;
  }
}

export function koFinal(ko) {
  return ko.rounds[ko.rounds.length - 1][0];
}

export function roundLabel(ko, r) {
  const remaining = ko.rounds.length - r;
  if (remaining === 1) return 'Final';
  if (remaining === 2) return 'Semifinals';
  if (remaining === 3) return 'Quarterfinals';
  return `Round of ${2 ** remaining}`;
}

// Would editing this match discard later results? Used for confirm dialogs.
export function hasDownstreamResults(ko, r, i) {
  let idx = i;
  for (let rr = r + 1; rr < ko.rounds.length; rr++) {
    idx = Math.floor(idx / 2);
    const m = ko.rounds[rr][idx];
    if (m && (m.scoreA != null || m.scoreB != null)) return true;
  }
  if (ko.thirdPlace && r === ko.rounds.length - 2 &&
      (ko.thirdPlace.scoreA != null || ko.thirdPlace.scoreB != null)) return true;
  return false;
}

// ------------------------------------------------------------ stage flow ---

export function initTournament(session) {
  const { format, groupCount } = session.settings;
  if (format === 'knockout') {
    session.stage = 'knockout';
    session.groups = [];
    session.ko = buildKnockout(session.teams.map((t) => t.id), session.settings);
  } else {
    session.stage = 'groups';
    session.ko = null;
    session.groups = buildGroups(session.teams, groupCount);
  }
}

// Qualifiers ranked: all group winners (best record first), then all
// runners-up, and so on. Returns { seeds, tiers } for bracket building.
export function qualifiers(session) {
  const advance = session.settings.advancePerGroup;
  const tables = session.groups.map((g) => ({ group: g, rows: groupTable(session, g) }));
  const seeds = [], tiers = [];
  for (let pos = 0; pos < advance; pos++) {
    const tier = tables
      .map(({ group, rows }) => rows[pos] && { teamId: rows[pos].team.id, groupId: group.id, ...rows[pos] })
      .filter(Boolean)
      .sort(crossGroupCompare);
    tiers.push(tier.map((t) => t.teamId));
    seeds.push(...tier.map((t) => t.teamId));
  }
  return { seeds, tiers };
}

// Best-effort: swap same-tier seeds so first-round pairs come from
// different groups where possible.
export function avoidSameGroupClashes(seeds, tiers, groupOf) {
  const size = bracketSize(seeds.length);
  const pos = seedPositions(size);
  const tierOf = (id) => tiers.findIndex((t) => t.includes(id));
  const out = seeds.slice();

  const pairOf = (seedIdx) => { // index of the paired seed slot in `pos`
    const at = pos.indexOf(seedIdx + 1);
    return pos[at % 2 === 0 ? at + 1 : at - 1] - 1;
  };
  const clash = (i) => {
    const j = pairOf(i);
    return j < out.length && out[j] != null && out[i] != null && groupOf(out[i]) === groupOf(out[j]);
  };

  for (let pass = 0; pass < 4; pass++) {
    let fixed = 0;
    for (let i = 0; i < out.length; i++) {
      if (!clash(i)) continue;
      for (let k = 0; k < out.length; k++) {
        if (k === i || k === pairOf(i)) continue;
        if (tierOf(out[k]) !== tierOf(out[i])) continue;
        [out[i], out[k]] = [out[k], out[i]];
        if (!clash(i) && !clash(k) && !clash(pairOf(i)) && !clash(pairOf(k))) { fixed++; break; }
        [out[i], out[k]] = [out[k], out[i]]; // revert
      }
    }
    if (!fixed) break;
  }
  return out;
}

export function startKnockout(session) {
  const { seeds, tiers } = qualifiers(session);
  const groupOf = (teamId) => {
    const g = session.groups.find((gr) => gr.teamIds.includes(teamId));
    return g ? g.id : null;
  };
  const ordered = avoidSameGroupClashes(seeds, tiers, groupOf);
  session.ko = buildKnockout(ordered, session.settings);
  session.stage = 'knockout';
}

// { champion, runnerUp, third } as teamIds (nulls while undecided).
export function podium(session) {
  if (session.ko) {
    const final = koFinal(session.ko);
    const champion = koWinner(final);
    const runnerUp = champion ? koLoser(final) : null;
    let third = null;
    if (session.ko.thirdPlace) third = koWinner(session.ko.thirdPlace);
    else if (session.ko.rounds.length >= 2) {
      const losers = session.ko.rounds[session.ko.rounds.length - 2].map(koLoser).filter(Boolean);
      third = losers[0] || null; // no bronze match: joint third, show first
    }
    return { champion, runnerUp, third };
  }
  const overall = groupsOverallRanking(session);
  return {
    champion: overall[0] ? overall[0].team.id : null,
    runnerUp: overall[1] ? overall[1].team.id : null,
    third: overall[2] ? overall[2].team.id : null,
  };
}

export function tournamentDecided(session) {
  if (session.stage === 'knockout' && session.ko) {
    if (!koWinner(koFinal(session.ko))) return false;
    if (session.ko.thirdPlace && !koWinner(session.ko.thirdPlace)) return false;
    return true;
  }
  if (session.settings.format === 'groups') return allGroupsDone(session);
  return false;
}
