// Round generation + standings for Americano and Mexicano sessions.
//
// Session shape:
// {
//   type: 'americano' | 'mexicano',
//   settings: { pointsPerMatch, courts, plannedRounds, scoringMode: 'split'|'race' },
//   players:  [{ id, name, active, joinedRound, pointsAdjust }],
//   rounds:   [{ n, matches: [{ id, court, a: [pid,pid], b: [pid,pid], scoreA, scoreB }], resting: [pid] }],
//   mexicanoPattern: 0,   // cycles on reshuffle so ranked rounds can still vary
// }
import { uid, shuffle } from '../util.js';

export function activePlayers(session) {
  return session.players.filter((p) => p.active);
}

export function maxCourts(session) {
  return Math.floor(activePlayers(session).length / 4);
}

export function courtsForRound(session) {
  return Math.max(1, Math.min(session.settings.courts, maxCourts(session)));
}

export function matchDone(m) {
  return m.scoreA != null && m.scoreB != null;
}

export function roundComplete(round) {
  return round.matches.length > 0 && round.matches.every(matchDone);
}

export function currentRound(session) {
  return session.rounds[session.rounds.length - 1] || null;
}

// Per-player aggregates across all scored matches.
export function playStats(session) {
  const stats = {};
  for (const p of session.players) {
    stats[p.id] = { played: 0, wins: 0, draws: 0, losses: 0, points: p.pointsAdjust || 0, against: 0, restedLast: false };
  }
  for (const round of session.rounds) {
    for (const m of round.matches) {
      if (!matchDone(m)) continue;
      const sideStats = [
        { ids: m.a, pts: m.scoreA, opp: m.scoreB },
        { ids: m.b, pts: m.scoreB, opp: m.scoreA },
      ];
      for (const side of sideStats) {
        for (const id of side.ids) {
          const st = stats[id];
          if (!st) continue;
          st.played++;
          st.points += side.pts;
          st.against += side.opp;
          if (side.pts > side.opp) st.wins++;
          else if (side.pts < side.opp) st.losses++;
          else st.draws++;
        }
      }
    }
  }
  const last = currentRound(session);
  if (last) for (const id of last.resting) if (stats[id]) stats[id].restedLast = true;
  return stats;
}

// How many times each pair has been partners / opponents (for fair pairing).
function pairCounts(session) {
  const partner = {}, opponent = {};
  const bump = (map, x, y) => {
    const k = x < y ? `${x}|${y}` : `${y}|${x}`;
    map[k] = (map[k] || 0) + 1;
  };
  for (const round of session.rounds) {
    for (const m of round.matches) {
      bump(partner, m.a[0], m.a[1]);
      bump(partner, m.b[0], m.b[1]);
      for (const x of m.a) for (const y of m.b) bump(opponent, x, y);
    }
  }
  const get = (map) => (x, y) => map[x < y ? `${x}|${y}` : `${y}|${x}`] || 0;
  return { partners: get(partner), opponents: get(opponent) };
}

// Everyone should play a similar number of games; recent resters play first.
function pickPlaying(session) {
  const stats = playStats(session);
  const pool = shuffle(activePlayers(session));
  pool.sort((a, b) => {
    const sa = stats[a.id], sb = stats[b.id];
    if (sa.played !== sb.played) return sa.played - sb.played;
    if (sa.restedLast !== sb.restedLast) return sa.restedLast ? -1 : 1;
    return 0;
  });
  const capacity = courtsForRound(session) * 4;
  return {
    playing: pool.slice(0, capacity),
    resting: pool.slice(capacity).map((p) => p.id),
  };
}

// The three ways a group of four can split into two teams. Order matters
// for Mexicano: index 0 is the classic 1&4 vs 2&3 split used by default.
const SPLITS = [
  [0, 3, 1, 2],
  [0, 2, 1, 3],
  [0, 1, 2, 3],
];

// Americano: search random arrangements, keep the one that repeats
// partners (heavily penalised) and opponents the least.
function pairAmericano(session, playing) {
  const { partners, opponents } = pairCounts(session);
  const groupCost = (a1, a2, b1, b2) =>
    3 * (partners(a1, a2) ** 2 + partners(b1, b2) ** 2) +
    opponents(a1, b1) + opponents(a1, b2) + opponents(a2, b1) + opponents(a2, b2);

  let best = null, bestCost = Infinity;
  const tries = Math.min(500, 60 * Math.max(1, playing.length / 4));
  for (let t = 0; t < tries && bestCost > 0; t++) {
    const order = shuffle(playing);
    const matches = [];
    let cost = 0;
    for (let i = 0; i < order.length; i += 4) {
      const g = order.slice(i, i + 4).map((p) => p.id);
      let bestSplit = null, bestSplitCost = Infinity;
      for (const s of SPLITS) {
        const c = groupCost(g[s[0]], g[s[1]], g[s[2]], g[s[3]]);
        if (c < bestSplitCost) { bestSplitCost = c; bestSplit = s.map((ix) => g[ix]); }
      }
      cost += bestSplitCost;
      matches.push({ a: [bestSplit[0], bestSplit[1]], b: [bestSplit[2], bestSplit[3]] });
    }
    if (cost < bestCost) { bestCost = cost; best = matches; }
  }
  return best;
}

// Mexicano: court 1 gets the top four of the standings, court 2 the next
// four, and so on. Within a court the default split is 1&4 vs 2&3.
function pairMexicano(session, playing) {
  const anyScored = session.rounds.some((r) => r.matches.some(matchDone));
  if (!anyScored) return pairAmericano(session, playing); // round 1: balanced random

  // Seed courts in exactly the order the leaderboard shows, so "court 1
  // takes the top four" is literally true even on point ties.
  const pos = new Map(standings(session).map((r, i) => [r.player.id, i]));
  const ranked = playing.slice().sort((a, b) => pos.get(a.id) - pos.get(b.id));
  const split = SPLITS[(session.mexicanoPattern || 0) % SPLITS.length];
  const matches = [];
  for (let i = 0; i < ranked.length; i += 4) {
    const g = ranked.slice(i, i + 4).map((p) => p.id);
    matches.push({ a: [g[split[0]], g[split[1]]], b: [g[split[2]], g[split[3]]] });
  }
  return matches;
}

// Build the next round (or a replacement for the current one on reshuffle).
export function generateRound(session, n) {
  if (activePlayers(session).length < 4) return null;
  const { playing, resting } = pickPlaying(session);
  const raw = session.type === 'mexicano' ? pairMexicano(session, playing) : pairAmericano(session, playing);
  if (!raw) return null;
  return {
    n,
    matches: raw.map((m, i) => ({ id: uid(), court: i + 1, a: m.a, b: m.b, scoreA: null, scoreB: null })),
    resting,
  };
}

export function appendNextRound(session) {
  const round = generateRound(session, session.rounds.length + 1);
  if (round) session.rounds.push(round);
  return round;
}

// Replace the last round's pairings. Any scores already entered in it are
// discarded (callers confirm with the user first).
export function reshuffleCurrentRound(session) {
  const last = currentRound(session);
  if (!last) return null;
  session.rounds.pop();
  // Cycle the split pattern only when the regenerated round is actually
  // ranked — round-1 reshuffles are random and never read the pattern.
  if (session.type === 'mexicano' && session.rounds.some((r) => r.matches.some(matchDone))) {
    session.mexicanoPattern = ((session.mexicanoPattern || 0) + 1) % SPLITS.length;
  }
  const round = generateRound(session, last.n);
  if (round) {
    session.rounds.push(round);
    // A late joiner slotted in via reshuffle really joins THIS round.
    const ids = new Set([...round.resting, ...round.matches.flatMap((m) => [...m.a, ...m.b])]);
    for (const p of session.players) {
      if (ids.has(p.id) && p.joinedRound > round.n) p.joinedRound = round.n;
    }
  } else {
    session.rounds.push(last); // safety: never lose a round
  }
  return round;
}

// Ranked standings. Points first, then wins, then point difference.
// A late joiner's starting bonus counts toward points but NOT toward the
// point-difference tiebreak — diff reflects on-court play only.
export function standings(session) {
  const stats = playStats(session);
  const rows = session.players.map((p) => ({
    player: p,
    ...stats[p.id],
    diff: stats[p.id].points - (p.pointsAdjust || 0) - stats[p.id].against,
  }));
  rows.sort((a, b) =>
    b.points - a.points || b.wins - a.wins || b.diff - a.diff || a.player.name.localeCompare(b.player.name));
  let rank = 0, prevKey = null;
  rows.forEach((r, i) => {
    const key = `${r.points}|${r.wins}|${r.diff}`;
    if (key !== prevKey) { rank = i + 1; prevKey = key; }
    r.rank = rank;
  });
  return rows;
}

// Average points of current active players — offered as the starting score
// for late joiners so they aren't stranded at the bottom.
export function averagePoints(session) {
  const rows = standings(session).filter((r) => r.player.active);
  if (!rows.length) return 0;
  return Math.round(rows.reduce((sum, r) => sum + r.points, 0) / rows.length);
}

export function addLatePlayer(session, name, startingPoints = 0) {
  const player = {
    id: uid(),
    name,
    active: true,
    joinedRound: session.rounds.length + 1,
    pointsAdjust: startingPoints,
  };
  session.players.push(player);
  return player;
}
