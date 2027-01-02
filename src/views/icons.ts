// Icons of the top bar (1.9), drawn here so icon-only buttons never depend on Home Assistant having loaded an icon set.
import { html, svg } from 'lit';

const PATH = {
  search: 'M9.5 3a6.5 6.5 0 0 1 4.9 10.8l5.9 5.9-1.4 1.4-5.9-5.9A6.5 6.5 0 1 1 9.5 3m0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9',
  sliders: 'M4 6h9v2H4zm14 0h2v2h-2zM14 4h2v6h-2zM4 16h3v2H4zm8 0h8v2h-8zM8 14h2v6H8z',
  down: 'M7 10l5 5 5-5z',
  right: 'M9 6l6 6-6 6z',
  close: 'M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z',
  more: 'M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4m0 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4m0 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4',
  help: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16m-1-4h2v2h-2zm1-10a4 4 0 0 0-4 4h2a2 2 0 1 1 4 0c0 2-3 1.8-3 5h2c0-2.3 3-2.5 3-5a4 4 0 0 0-4-4',
  full: 'M5 5h5v2H7v3H5zm9 0h5v5h-2V7h-3zm3 9h2v5h-5v-2h3zm-7 3v2H5v-5h2v3z',
  refresh: 'M17.65 6.35A8 8 0 1 0 19.7 14h-2.1A6 6 0 1 1 12 6c1.7 0 3.1.7 4.2 1.8L13 11h7V4z',
  scan: 'M12 2a10 10 0 1 0 10 10h-2a8 8 0 1 1-8-8zm0 4a6 6 0 1 0 6 6h-2a4 4 0 1 1-4-4zm0 4a2 2 0 1 0 2 2z',
  tree: 'M3 3h6v4H3zm12 7h6v4h-6zm0 7h6v4h-6zM5 7h2v4h8v2H7v5h8v2H5z',
  circle: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16',
  web: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6m12 1a3 3 0 1 0 0 6 3 3 0 0 0 0-6m-6 11a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 5.2v1.6l12 1V6.2zm.7.4-1.4.8 6 12 1.4-.8zM17.3 6.6l-6 11 1.4.8 6-11z',
  columns: 'M3 10h4v4H3zm7-7h4v4h-4zm0 7h4v4h-4zm0 7h4v4h-4zm7-10h4v4h-4zm0 7h4v4h-4z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  minus: 'M5 11h14v2H5z',
  map: 'M3 3h8v8H3zm10 0h8v5h-8zm0 7h8v11h-8zM3 13h8v8H3z',
  check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  guide: 'M3 5.4 4.4 4l1.3 1.3L8.6 2.4 10 3.8 5.7 8zM12 5h9v2h-9zM3 12.4 4.4 11l1.3 1.3 2.9-2.9 1.4 1.4L5.7 15zM12 12h9v2h-9zM4 18h4v2H4zm8 1h9v2h-9z',
  undo: 'M12.5 8c-2.6 0-5 1-6.9 2.6L2 7v9h9l-3.6-3.6A8 8 0 0 1 20 16l2.4-.8A10.5 10.5 0 0 0 12.5 8',
  arrange: 'M12 2 8 6h3v5H6V8l-4 4 4 4v-3h5v5H8l4 4 4-4h-3v-5h5v3l4-4-4-4v3h-5V6h3z',
  warn: 'M12 2 1 21h22zm1 16h-2v-2h2zm0-4h-2v-4h2z',
} as const;

export type IconName = keyof typeof PATH;
export const icon = (name: IconName, size = 16) =>
  html`<svg class="mi" width=${size} height=${size} viewBox="0 0 24 24" aria-hidden="true">${svg`<path fill="currentColor" d=${PATH[name]}/>`}</svg>`;
