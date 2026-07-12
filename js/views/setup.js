// New-game wizard for all three modes. Local state only — the session is
// created in the store when the user hits Start.
import { h, uid, clamp, plural } from '../util.js';
import { ic } from '../icons.js';
import { addSession } from '../store.js';
import { appendNextRound } from '../engine/americano.js';
import { initTournament } from '../engine/tournament.js';
import { header, stepper, settingRow, segmented, toggle, toast } from './components.js';

const TITLES = { americano: 'New Americano', mexicano: 'New Mexicano', tournament: 'New Tournament' };

function defaultName(mode) {
  const d = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${mode[0].toUpperCase()}${mode.slice(1)} · ${d}`;
}

export function setupView(mode) {
  if (mode === 'tournament') return tournamentSetup();
  return americanoSetup(mode);
}

// ---------------------------------------------------- shared: name roster

// groups (optional): parallel array of 'a'|'b' — tapping a chip's name
// toggles its group (used for mixed pairs).
function rosterEditor({ placeholder, names, groups, onChange, min, entity }) {
  const wrap = h('div', { class: 'stack' });
  const render = () => {
    const input = h('input', {
      class: 'input', placeholder, autocomplete: 'off', maxlength: 24,
      enterkeyhint: 'done', autocapitalize: 'words',
    });
    const add = () => {
      const name = input.value.trim();
      if (!name) return;
      if (names.some((n) => n.toLowerCase() === name.toLowerCase())) { toast('That name is already in'); return; }
      names.push(name);
      if (groups) {
        // Balance the groups as people are typed in.
        const a = groups.filter((g) => g === 'a').length;
        groups.push(a <= groups.length - a ? 'a' : 'b');
      }
      onChange();
      render();
      // Keep the typing flow going. onChange re-renders the whole step, so
      // look the fresh input up in the document — `wrap` may be detached.
      setTimeout(() => document.querySelector('.input-row input')?.focus(), 30);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
    wrap.replaceChildren(
      h('div', { class: 'input-row' },
        input,
        h('button', { class: 'btn', onclick: add, 'aria-label': 'Add' }, ic('plus', 22))),
      names.length
        ? h('div', { class: 'chip-row' },
            names.map((n, i) => h('span', { class: 'chip' + (groups ? ` grp-${groups[i]}` : '') },
              groups
                ? h('button', {
                    class: 'grp-tap',
                    'aria-label': `${n}: switch group`,
                    onclick: () => { groups[i] = groups[i] === 'a' ? 'b' : 'a'; onChange(); render(); },
                  }, h('span', { class: 'gdot' }), n)
                : n,
              h('button', { class: 'rm', 'aria-label': `Remove ${n}`, onclick: () => { names.splice(i, 1); if (groups) groups.splice(i, 1); onChange(); render(); } }, ic('x', 16)))))
        : h('div', { class: 'empty' }, ic('users', 30), `Add at least ${plural(min, entity)} to get going`),
    );
  };
  render();
  return wrap;
}

// -------------------------------------------------- americano / mexicano

const PARTNER_MODES = [
  { value: 'rotating', label: 'Rotating' },
  { value: 'mixed', label: 'Mixed pairs' },
  { value: 'fixed', label: 'Fixed teams' },
];
const MODE_HELP = {
  rotating: 'Classic — a new partner every round, points are yours alone.',
  mixed: 'Mixicano — every pair is one woman + one man (or any two groups you define below). Points stay individual.',
  fixed: 'Team americano — enter pairs as teams; partners never change.',
};

function americanoSetup(mode) {
  const state = {
    step: 0,
    names: [],
    groups: [], // parallel to names; used in mixed mode
    groupNames: { a: 'Women', b: 'Men' }, // renamable — level mixes work too
    partnerMode: 'rotating',
    name: defaultName(mode),
    pointsPerMatch: 21,
    scoringMode: 'split',
    courts: null, // null = auto max
    plannedRounds: 8,
  };

  const root = h('div');
  const render = () => {
    const pm = state.partnerMode;
    const n = state.names.length;
    const nA = state.groups.filter((g) => g === 'a').length;
    const nB = n - nA;
    const maxCourts = Math.max(1,
      pm === 'fixed' ? Math.floor(n / 2) :
      pm === 'mixed' ? Math.floor(Math.min(nA, nB) / 2) :
      Math.floor(n / 4));
    const courts = state.courts == null ? maxCourts : clamp(state.courts, 1, maxCourts);
    const onCourt = courts * (pm === 'fixed' ? 2 : 4);
    const resting = pm === 'mixed'
      ? (nA - courts * 2) + (nB - courts * 2)
      : n - (pm === 'fixed' ? courts * 2 : Math.min(onCourt, n - (n % 4)));

    const canContinue =
      pm === 'fixed' ? n >= 2 :
      pm === 'mixed' ? (nA >= 2 && nB >= 2) :
      n >= 4;

    const capacityHint = () => {
      if (pm === 'fixed') {
        return `${plural(n, 'team')} → up to ${plural(Math.floor(n / 2), 'court')}` +
          (n % 2 ? ', 1 team resting each round' : '');
      }
      if (pm === 'mixed') {
        const mc = Math.floor(Math.min(nA, nB) / 2);
        return `${state.groupNames.a} ${nA} · ${state.groupNames.b} ${nB} → up to ${plural(mc, 'court')}` +
          (mc < 1 ? ` — need at least 2 in each group` : '');
      }
      return `${plural(n, 'player')} → up to ${plural(Math.floor(n / 4), 'court')}` +
        (n % 4 ? `, ${n % 4} resting each round` : ' — everybody plays every round');
    };

    const stepPlayers = h('div', { class: 'stack' },
      h('div', { class: 'section-title' }, ic('shuffle', 15), 'Partners'),
      segmented(PARTNER_MODES, pm, (v) => { state.partnerMode = v; render(); }),
      h('p', { class: 'sheet-sub' }, MODE_HELP[pm]),
      pm === 'mixed'
        ? h('div', { class: 'grp-names' },
            h('div', { class: 'grp-name-field grp-a' }, h('span', { class: 'gdot' }),
              h('input', {
                class: 'input', value: state.groupNames.a, maxlength: 14, 'aria-label': 'First group name',
                oninput: (e) => { state.groupNames.a = e.target.value.trim() || 'Group A'; },
              })),
            h('div', { class: 'grp-name-field grp-b' }, h('span', { class: 'gdot' }),
              h('input', {
                class: 'input', value: state.groupNames.b, maxlength: 14, 'aria-label': 'Second group name',
                oninput: (e) => { state.groupNames.b = e.target.value.trim() || 'Group B'; },
              })))
        : null,
      pm === 'mixed'
        ? h('div', { class: 'hintbar' }, ic('users', 17),
            h('span', null, `Every pair gets one ${state.groupNames.a.toLowerCase()} and one ${state.groupNames.b.toLowerCase()} player. Tap a name to switch its group — rename the groups above if yours differ.`))
        : null,
      h('div', { class: 'section-title' }, ic('users', 15), pm === 'fixed' ? 'Teams' : 'Who is playing?'),
      rosterEditor({
        placeholder: pm === 'fixed' ? 'Team name (e.g. Ana & Ben)…' : 'Player name…',
        names: state.names,
        groups: pm === 'mixed' ? state.groups : null,
        min: pm === 'fixed' ? 2 : 4,
        entity: pm === 'fixed' ? 'team' : 'player',
        onChange: () => render(),
      }),
      n >= 2 ? h('div', { class: 'hintbar' }, ic('ball', 18), h('span', null, capacityHint())) : null,
      h('button', {
        class: 'btn primary', disabled: !canContinue,
        onclick: () => { state.step = 1; render(); window.scrollTo(0, 0); },
      }, 'Continue', ic('arrowR', 20)),
    );

    const pointsPresets = h('div', { class: 'presets' },
      [16, 21, 24, 32].map((v) => h('button', {
        class: state.pointsPerMatch === v ? 'on' : '',
        onclick: () => { state.pointsPerMatch = v; render(); },
      }, String(v))));

    const stepSettings = h('div', { class: 'stack' },
      h('div', { class: 'field' },
        h('label', null, 'Session name'),
        h('input', {
          class: 'input', value: state.name, maxlength: 32,
          oninput: (e) => { state.name = e.target.value; },
        })),

      h('div', { class: 'section-title' }, ic('ball', 15), 'Scoring'),
      h('div', { class: 'card stack' },
        segmented([
          { value: 'split', label: 'Split X points' },
          { value: 'race', label: 'First to X' },
        ], state.scoringMode, (v) => { state.scoringMode = v; render(); }),
        h('p', { class: 'sheet-sub' }, state.scoringMode === 'split'
          ? 'Each match plays exactly X points — the two scores always add up to X. The classic americano format.'
          : 'First team to reach X points wins the match. Both scores are recorded.'),
        settingRow('Points per match', stepper(state.pointsPerMatch, {
          min: 4, max: 99, onChange: (v) => { state.pointsPerMatch = v; pointsPresets.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.textContent) === v)); },
        })),
        pointsPresets),

      h('div', { class: 'section-title' }, ic('sliders', 15), 'Format'),
      h('div', { class: 'card' },
        settingRow('Courts', stepper(courts, {
          min: 1, max: maxCourts, onChange: (v) => { state.courts = v; render(); },
        }), (pm === 'fixed' ? `${plural(courts * 2, 'team')} on court` : `${plural(onCourt, 'player')} on court`) +
           (resting > 0 ? `, ${resting} resting` : '')),
        settingRow('Rounds', stepper(state.plannedRounds, {
          min: 1, max: 50, onChange: (v) => { state.plannedRounds = v; },
        }), 'You can add more rounds any time')),

      h('button', { class: 'btn primary', onclick: start }, ic('play', 20), 'Start round 1'),
    );

    function start() {
      const session = {
        type: mode,
        name: state.name.trim() || defaultName(mode),
        settings: {
          pointsPerMatch: state.pointsPerMatch,
          scoringMode: state.scoringMode,
          partnerMode: state.partnerMode,
          groupNames: state.partnerMode === 'mixed' ? { ...state.groupNames } : null,
          courts,
          plannedRounds: state.plannedRounds,
        },
        players: state.names.map((nm, i) => ({
          id: uid(), name: nm, active: true, joinedRound: 1, pointsAdjust: 0,
          group: state.partnerMode === 'mixed' ? state.groups[i] : null,
        })),
        rounds: [],
        mexicanoPattern: 0,
      };
      appendNextRound(session);
      const saved = addSession(session);
      location.hash = `#/s/${saved.id}`;
    }

    root.replaceChildren(
      header(TITLES[mode], { back: () => { state.step === 0 ? (location.hash = '') : (state.step = 0, render()); } }),
      h('div', { class: 'main no-nav stack' },
        h('div', { class: 'wiz-steps' },
          h('span', { class: 'on' }), h('span', { class: state.step >= 1 ? 'on' : '' })),
        state.step === 0 ? stepPlayers : stepSettings));
  };
  render();
  return root;
}

// ------------------------------------------------------------- tournament

function tournamentSetup() {
  const state = {
    step: 0,
    names: [],
    name: defaultName('tournament'),
    format: 'both',
    groupCount: 2,
    advancePerGroup: 2,
    thirdPlace: false,
    target: 0, // 0 = free scoring
  };

  const root = h('div');
  const render = () => {
    const n = state.names.length;
    // Clamp on read only — mutating state here would freeze defaults while
    // the roster is still being typed in.
    const maxGroups = Math.max(1, Math.floor(n / 2));
    const groupCount = clamp(state.groupCount, 1, maxGroups);
    const minGroupSize = Math.floor(n / groupCount);
    const advancePerGroup = clamp(state.advancePerGroup, 1, Math.max(1, minGroupSize));
    const qualifierCount = advancePerGroup * groupCount;

    const usesGroups = state.format !== 'knockout';
    const usesKO = state.format !== 'groups';
    const minTeams = state.format === 'both' ? 4 : state.format === 'groups' ? 3 : 2;

    const stepTeams = h('div', { class: 'stack' },
      h('div', { class: 'section-title' }, ic('users', 15), 'Teams'),
      h('p', { class: 'sheet-sub' }, 'A team is a fixed pair — name it after the players, e.g. “Ana & Ben”.'),
      rosterEditor({
        placeholder: 'Team name…', names: state.names, min: minTeams, entity: 'team',
        onChange: () => render(),
      }),
      h('button', {
        class: 'btn primary', disabled: n < minTeams,
        onclick: () => { state.step = 1; render(); window.scrollTo(0, 0); },
      }, 'Continue', ic('arrowR', 20)),
    );

    const stepFormat = h('div', { class: 'stack' },
      h('div', { class: 'field' },
        h('label', null, 'Tournament name'),
        h('input', { class: 'input', value: state.name, maxlength: 32, oninput: (e) => { state.name = e.target.value; } })),

      h('div', { class: 'section-title' }, ic('trophy', 15), 'Format'),
      segmented([
        { value: 'groups', label: 'Groups', icon: 'grid' },
        { value: 'knockout', label: 'Knockout', icon: 'bracket' },
        { value: 'both', label: 'Both', icon: 'trophy' },
      ], state.format, (v) => { state.format = v; render(); }),
      h('p', { class: 'sheet-sub' },
        state.format === 'groups' ? 'Round-robin groups — every team plays every team in its group. Final ranking from the tables.'
          : state.format === 'knockout' ? 'Straight single-elimination bracket. Lose once and you are out.'
          : 'Round-robin groups first, then the best teams advance to a knockout bracket.'),

      h('div', { class: 'card' },
        usesGroups ? settingRow('Groups', stepper(groupCount, {
          min: 1, max: maxGroups, onChange: (v) => { state.groupCount = v; render(); },
        }), `${n} teams → groups of ${minGroupSize}${n % groupCount ? '–' + (minGroupSize + 1) : ''}`) : null,
        state.format === 'both' ? settingRow('Advance per group', stepper(advancePerGroup, {
          min: 1, max: Math.max(1, minGroupSize), onChange: (v) => { state.advancePerGroup = v; render(); },
        }), `${plural(qualifierCount, 'team')} reach the knockout`) : null,
        usesKO ? settingRow('Third-place match', toggle(state.thirdPlace, (v) => { state.thirdPlace = v; }),
          'Bronze final between the semifinal losers') : null,
        settingRow('Score target', stepper(state.target, {
          min: 0, max: 99, onChange: (v) => { state.target = v; },
        }), 'Shown as a reminder when scoring · 0 = free')),

      state.format === 'both' && qualifierCount < 2
        ? h('div', { class: 'hintbar' }, ic('clock', 18), h('span', null, 'At least 2 teams must advance to play a knockout.'))
        : null,

      h('button', {
        class: 'btn primary',
        disabled: state.format === 'both' && qualifierCount < 2,
        onclick: start,
      }, ic('play', 20), 'Start tournament'),
    );

    function start() {
      const session = {
        type: 'tournament',
        name: state.name.trim() || defaultName('tournament'),
        settings: {
          format: state.format,
          groupCount: usesGroups ? groupCount : 0,
          advancePerGroup: state.format === 'both' ? advancePerGroup : 0,
          thirdPlace: usesKO ? state.thirdPlace : false,
          pointsPerMatch: state.target,
        },
        teams: state.names.map((nm) => ({ id: uid(), name: nm })),
        groups: [],
        ko: null,
        stage: null,
      };
      initTournament(session);
      const saved = addSession(session);
      location.hash = `#/s/${saved.id}`;
    }

    root.replaceChildren(
      header(TITLES.tournament, { back: () => { state.step === 0 ? (location.hash = '') : (state.step = 0, render()); } }),
      h('div', { class: 'main no-nav stack' },
        h('div', { class: 'wiz-steps' },
          h('span', { class: 'on' }), h('span', { class: state.step >= 1 ? 'on' : '' })),
        state.step === 0 ? stepTeams : stepFormat));
  };
  render();
  return root;
}
