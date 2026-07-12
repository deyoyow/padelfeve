// Hand-drawn SVG icon set — 24×24 viewBox, 1.8 stroke, round caps.
// Usage: icon('trophy') returns an inline SVG string; ic('trophy') a DOM node.
import { h } from './util.js';

const P = (d) => `<path d="${d}"/>`;

const ICONS = {
  home: P('M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5Z'),
  plus: P('M12 5v14M5 12h14'),
  minus: P('M5 12h14'),
  users: P('M8.5 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z M2.75 20c.4-3.2 2.8-5 5.75-5s5.35 1.8 5.75 5 M15.5 11.3a3 3 0 1 0-1.4-5.8 M17.1 15.3c2.2.5 3.8 2 4.15 4.7'),
  userPlus: P('M10 11.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z M4 20c.4-3.2 2.9-5 6-5 1.6 0 3 .45 4.1 1.3 M18.5 12v6 M15.5 15h6'),
  trophy: P('M7 4h10v5.5a5 5 0 0 1-10 0V4Z M7 6H4.5a0 0 0 0 0 0 0c0 2.8 1 4.5 3 5 M17 6h2.5c0 2.8-1 4.5-3 5 M12 14.5V18 M8.5 21h7 M12 18c-1.2 0-2 .9-2.4 3h4.8c-.4-2.1-1.2-3-2.4-3Z'),
  shuffle: P('M3 7h3.2c1.7 0 2.8.8 3.8 2.2l3 4.6c1 1.4 2.1 2.2 3.8 2.2H20 M20 16l-2.5-2.5M20 16l-2.5 2.5 M3 16.5h3.2c1.2 0 2.1-.4 2.9-1.1 M20 7.5h-3.2c-1.2 0-2.1.4-2.9 1.1 M20 7.5 17.5 5M20 7.5 17.5 10'),
  podium: P('M9 21V10h6v11 M9 21H3.5v-6H9 M15 21h5.5v-8H15 M12 3l.95 1.9 2.1.3-1.5 1.5.35 2.1L12 7.8l-1.9 1 .35-2.1-1.5-1.5 2.1-.3L12 3Z'),
  chevL: P('M14.5 5.5 8 12l6.5 6.5'),
  chevR: P('M9.5 5.5 16 12l-6.5 6.5'),
  x: P('M6 6l12 12M18 6 6 18'),
  check: P('M4.5 12.5 10 18 19.5 6.5'),
  pencil: P('M4 20l.9-3.6L16.2 5.1a2 2 0 0 1 2.8 0l0 0a2 2 0 0 1 0 2.8L7.6 19.1 4 20Z M14.5 6.8l2.7 2.7'),
  sliders: P('M4 8h8 M16 8h4 M14 5.5v5 M4 16h4 M12 16h8 M8 13.5v5'),
  grid: P('M4 4h7v7H4V4Z M13 4h7v7h-7V4Z M4 13h7v7H4v-7Z M13 13h7v7h-7v-7Z'),
  bracket: P('M3 5h4v4 M3 15h4v4 M7 7h4.5 M7 17h4.5 M11.5 7v10 M11.5 12H16 M16 10v4h4.5'),
  clock: P('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7.5V12l3 2'),
  flame: P('M12 21c-3.9 0-6.5-2.5-6.5-6 0-2.5 1.4-4.3 2.7-5.8C9.4 7.8 10.5 6.5 10.7 4c3 1.6 3.6 4 3.4 6 1-.4 1.7-1 2-2.3 1.5 1.7 2.4 3.7 2.4 5.7 0 3.6-2.6 7.6-6.5 7.6Z M12 21c-1.7 0-2.8-1.3-2.8-3 0-1.5 1-2.4 2.8-4 1.8 1.6 2.8 2.5 2.8 4 0 1.7-1.1 3-2.8 3Z'),
  ball: P('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M5.5 6a9 9 0 0 1 0 12 M18.5 6a9 9 0 0 0 0 12'),
  play: P('M8 5.5v13l11-6.5-11-6.5Z'),
  dots: P('M12 6.2h.01M12 12h.01M12 17.8h.01'),
  trash: P('M5 7h14 M9.5 7V4.5h5V7 M6.5 7l.8 13h9.4l.8-13 M10 11v5.5M14 11v5.5'),
  arrowR: P('M4 12h16 M14 6l6 6-6 6'),
  refresh: P('M20 12a8 8 0 1 1-2.5-5.8 M18 3v3.5h-3.5'),
  medal: P('M12 15.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z M9.2 14.6 7.5 21l4.5-2.4L16.5 21l-1.7-6.4 M12 8.2l.8 1.6 1.7.25-1.25 1.2.3 1.75L12 12.2l-1.55.8.3-1.75-1.25-1.2 1.7-.25.8-1.6Z'),
  zap: P('M13 3 5 13.5h5L11 21l8-10.5h-5L13 3Z'),
  moon: P('M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z'),
  download: P('M12 4v11 M7.5 11 12 15.5 16.5 11 M4.5 19.5h15'),
};

export function icon(name, size = 24, cls = '') {
  const body = ICONS[name] || ICONS.ball;
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function ic(name, size = 24, cls = '') {
  return h('span', { class: 'icw', html: icon(name, size, cls) });
}
