// Router + boot. Hash routes: '' home, '#/new/:mode' setup, '#/s/:id' session.
import { subscribe, getSession } from './store.js';
import { homeView } from './views/home.js';
import { setupView } from './views/setup.js';
import { playView } from './views/play.js';
import { tournamentView } from './views/tourny.js';
import { closeSheet } from './views/components.js';

const root = document.getElementById('app');

function route() {
  const hash = location.hash.replace(/^#\/?/, '');
  const [head, arg] = hash.split('/');
  if (head === 'new' && ['americano', 'mexicano', 'tournament'].includes(arg)) {
    return setupView(arg);
  }
  if (head === 's' && arg) {
    const session = getSession(arg);
    if (session) return session.type === 'tournament' ? tournamentView(session) : playView(session);
  }
  return homeView();
}

let lastHash = location.hash;
function render() {
  root.replaceChildren(route());
}

window.addEventListener('hashchange', () => {
  closeSheet();
  if (location.hash !== lastHash) window.scrollTo(0, 0);
  lastHash = location.hash;
  render();
});

subscribe(render);
render();

// Offline support (secure contexts only — https or localhost dev).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline still optional */ });
  });
}
