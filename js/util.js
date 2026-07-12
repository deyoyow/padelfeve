// Small shared helpers — no dependencies.

export function uid() {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
}

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Hyperscript-style DOM builder. Children may be nodes, strings, arrays or null.
export function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'html') node.innerHTML = v; // trusted internal markup (icons) only
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, v);
    }
  }
  const append = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(append); return; }
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  };
  children.forEach(append);
  return node;
}

export function fmtDate(ts) {
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many || one + 's'}`;
}

export function vibrate(ms = 8) {
  try { navigator.vibrate && navigator.vibrate(ms); } catch { /* unsupported */ }
}

// iOS has no contextmenu on long-press, so detect it via pointer events.
export function onLongPress(node, fn, ms = 550) {
  let timer = null;
  const start = () => { timer = setTimeout(() => { timer = null; vibrate(12); fn(); }, ms); };
  const cancel = () => { if (timer) clearTimeout(timer); timer = null; };
  node.addEventListener('pointerdown', start);
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointermove', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('contextmenu', (e) => e.preventDefault());
}

// First names used for quick-fill hints in inputs.
export const NAME_HINTS = ['Ale', 'Bea', 'Carlos', 'Dana', 'Emil', 'Fede', 'Gala', 'Hugo', 'Ines', 'Juan', 'Kika', 'Leo', 'Mia', 'Nico', 'Olga', 'Pau'];
