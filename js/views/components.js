// Shared widgets: header, bottom nav, sheets, steppers, score pad, toast.
import { h, clamp, vibrate } from '../util.js';
import { ic } from '../icons.js';

// ------------------------------------------------------------------ chrome

export function header(title, { sub, back, action } = {}) {
  return h('div', { class: 'hdr' },
    back
      ? h('button', { class: 'hdr-btn', 'aria-label': 'Back', onclick: back }, ic('chevL', 22))
      : null,
    h('div', { class: 'hdr-title' + (back && action ? ' center' : '') },
      title, sub ? h('span', { class: 'sub' }, sub) : null),
    action || (back ? h('div', { class: 'hdr-spacer' }) : null),
  );
}

export function bottomNav(tabs, active, onChange) {
  return h('div', { class: 'bottom-nav' },
    h('div', { class: 'bn-inner' },
      tabs.map((t) =>
        h('button', {
          class: active === t.id ? 'on' : '',
          onclick: () => { vibrate(4); onChange(t.id); },
        }, ic(t.icon, 23), t.label))));
}

// ------------------------------------------------------------------ sheets

let sheetLayer = null;

export function openSheet(render) {
  closeSheet();
  const veil = h('div', {
    class: 'sheet-veil',
    onclick: (e) => { if (e.target === veil) closeSheet(); },
  });
  const sheet = h('div', { class: 'sheet' }, h('div', { class: 'grab' }));
  veil.append(sheet);
  document.body.append(veil);
  sheetLayer = veil;
  render(sheet, closeSheet);
}

export function closeSheet() {
  if (sheetLayer) { sheetLayer.remove(); sheetLayer = null; }
}

export function confirmSheet({ title, body, yes = 'Confirm', danger = false }, onYes) {
  openSheet((sheet, close) => {
    sheet.append(
      h('h3', null, title),
      body ? h('p', { class: 'sheet-sub', style: { marginBottom: '6px' } }, body) : null,
      h('div', { class: 'btn-row', style: { marginTop: '18px' } },
        h('button', { class: 'btn ghost', onclick: close }, 'Cancel'),
        h('button', {
          class: 'btn ' + (danger ? 'danger' : 'primary'),
          onclick: () => { close(); onYes(); },
        }, yes)));
  });
}

export function toast(msg) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const el = h('div', { class: 'toast' }, msg);
  document.body.append(el);
  setTimeout(() => el.remove(), 2200);
}

// Share via the native sheet (iOS/Android); fall back to the clipboard.
export function shareText(text) {
  if (navigator.share) {
    navigator.share({ text }).catch(() => { /* user dismissed */ });
  } else if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('Copied to clipboard'));
  } else {
    toast('Sharing is not available here');
  }
}

// ----------------------------------------------------------------- inputs

export function stepper(value, { min = 0, max = 99, onChange, suffix }) {
  const wrap = h('div', { class: 'stepper' });
  const render = () => {
    wrap.replaceChildren(
      h('button', { class: 'step-btn', disabled: value <= min, 'aria-label': 'Decrease', onclick: () => { value = clamp(value - 1, min, max); vibrate(4); onChange(value); render(); } }, ic('minus', 22)),
      h('div', { class: 'val' }, String(value), suffix ? h('small', null, suffix) : null),
      h('button', { class: 'step-btn', disabled: value >= max, 'aria-label': 'Increase', onclick: () => { value = clamp(value + 1, min, max); vibrate(4); onChange(value); render(); } }, ic('plus', 22)),
    );
  };
  render();
  wrap.update = (v) => { value = v; render(); };
  return wrap;
}

export function settingRow(label, control, small) {
  return h('div', { class: 'setting-row' },
    h('div', { class: 'lbl' }, label, small ? h('small', null, small) : null),
    control);
}

export function toggle(on, onChange) {
  const btn = h('button', {
    class: 'toggle' + (on ? ' on' : ''),
    role: 'switch',
    'aria-checked': String(on),
    onclick: () => { on = !on; btn.classList.toggle('on', on); btn.setAttribute('aria-checked', String(on)); vibrate(5); onChange(on); },
  });
  return btn;
}

export function segmented(options, value, onChange) {
  const seg = h('div', { class: 'seg' });
  const render = () => {
    seg.replaceChildren(...options.map((o) =>
      h('button', {
        class: value === o.value ? 'on' : '',
        onclick: () => { value = o.value; vibrate(4); onChange(value); render(); },
      }, o.icon ? ic(o.icon, 18) : null, o.label)));
  };
  render();
  return seg;
}

// -------------------------------------------------------------- score pad
//
// mode 'split':  scores always sum to `target` — one slider controls the split.
// mode 'free':   both sides entered independently (0..99), ties allowed if `allowTie`.
// mode 'race':   free entry but the winner must reach exactly `target`.

export function scoreSheet({ title, sub, nameA, nameB, scoreA, scoreB, mode, target, allowTie = true, onSave, onClear }) {
  openSheet((sheet, close) => {
    let a = scoreA, b = scoreB;
    if (mode === 'split') {
      if (a == null || b == null) { a = Math.ceil(target / 2); b = target - a; }
    } else {
      a = a ?? 0; b = b ?? 0;
    }

    const numA = h('div', { class: 'sp-num' }, String(a));
    const numB = h('div', { class: 'sp-num' }, String(b));
    const saveBtn = h('button', { class: 'btn primary', onclick: save }, 'Save score');
    const errEl = h('p', { class: 'sheet-sub', style: { color: 'var(--danger)', minHeight: '20px', textAlign: 'center', marginTop: '4px' } });

    function validate() {
      if (mode === 'split' && a + b !== target) return `Scores must add up to ${target}`;
      if (mode === 'race') {
        const hi = Math.max(a, b), lo = Math.min(a, b);
        if (hi !== target) return `Winner needs exactly ${target} points`;
        if (lo >= target) return `Only one side can reach ${target}`;
      }
      if (!allowTie && a === b) return 'A winner is required — no ties here';
      return null;
    }
    function paint() {
      numA.textContent = String(a);
      numB.textContent = String(b);
      numA.classList.toggle('lead', a > b);
      numB.classList.toggle('lead', b > a);
      const err = validate();
      errEl.textContent = err || '';
      saveBtn.disabled = !!err;
      if (slider) {
        slider.value = a;
        slider.style.setProperty('--fill', `${(a / target) * 100}%`);
      }
    }
    function save() {
      if (validate()) return;
      vibrate(10);
      close();
      onSave(a, b);
    }

    let slider = null;
    const controls = [];
    if (mode === 'split') {
      slider = h('input', {
        type: 'range', min: 0, max: target, step: 1, value: a, 'aria-label': `${nameA} points`,
        oninput: () => { a = Number(slider.value); b = target - a; paint(); },
      });
      controls.push(
        h('div', { class: 'sp-slider' }, slider),
        h('div', { class: 'sp-btns' },
          h('button', { class: 'step-btn', 'aria-label': 'Minus one', onclick: () => { a = clamp(a - 1, 0, target); b = target - a; vibrate(4); paint(); } }, ic('minus', 24)),
          h('button', { class: 'step-btn', 'aria-label': 'Plus one', onclick: () => { a = clamp(a + 1, 0, target); b = target - a; vibrate(4); paint(); } }, ic('plus', 24))),
      );
    } else {
      const stepBtns = (get, set) => h('div', { class: 'sp-btns' },
        h('button', { class: 'step-btn', 'aria-label': 'Minus one', onclick: () => { set(clamp(get() - 1, 0, 99)); vibrate(4); paint(); } }, ic('minus', 24)),
        h('button', { class: 'step-btn', 'aria-label': 'Plus one', onclick: () => { set(clamp(get() + 1, 0, 99)); vibrate(4); paint(); } }, ic('plus', 24)));
      controls.push(h('div', { class: 'scorepad', style: { marginTop: '4px' } },
        stepBtns(() => a, (v) => { a = v; }),
        h('div'),
        stepBtns(() => b, (v) => { b = v; })));
      if (target) {
        controls.push(h('p', { class: 'sheet-sub', style: { textAlign: 'center' } }, `Playing to ${target}`));
      }
    }

    sheet.append(
      h('h3', null, title),
      sub ? h('p', { class: 'sheet-sub' }, sub) : null,
      h('div', { class: 'scorepad' },
        h('div', { class: 'sp-team' }, numA, h('div', { class: 'names' }, nameA)),
        h('div', { class: 'sp-vs' }, 'vs'),
        h('div', { class: 'sp-team' }, numB, h('div', { class: 'names' }, nameB))),
      ...controls,
      errEl,
      h('div', { class: 'btn-row', style: { marginTop: '10px' } },
        onClear && scoreA != null
          ? h('button', { class: 'btn ghost', onclick: () => { close(); onClear(); } }, 'Clear')
          : h('button', { class: 'btn ghost', onclick: close }, 'Cancel'),
        saveBtn),
    );
    paint();
  });
}

// Simple one-field text prompt in a sheet.
export function promptSheet({ title, sub, value = '', placeholder = '', yes = 'Save' }, onSave) {
  openSheet((sheet, close) => {
    const input = h('input', { class: 'input', value, placeholder, autocomplete: 'off', maxlength: 32 });
    const submit = () => {
      const v = input.value.trim();
      if (!v) return;
      close();
      onSave(v);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    sheet.append(
      h('h3', null, title),
      sub ? h('p', { class: 'sheet-sub' }, sub) : null,
      h('div', { style: { marginTop: '14px' } }, input),
      h('div', { class: 'btn-row', style: { marginTop: '14px' } },
        h('button', { class: 'btn ghost', onclick: close }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: submit }, yes)));
    setTimeout(() => input.focus(), 80);
  });
}
