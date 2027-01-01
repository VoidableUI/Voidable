// SPDX-License-Identifier: MIT
//
// Writes src/icon-paths.ts: the outline icons of Tabler (@tabler/icons, pinned in package.json, a development
// dependency only) under the names of the A2UI catalog. Run it after a change of TABLER or of the version:
//   node scripts/icons.mjs
// tests/icons.test.ts fails while the file differs from what this writes. THIRD-PARTY.txt holds Tabler's licence.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

/** The Tabler icon of each A2UI name. */
export const TABLER = {
  accountCircle: 'user-circle',
  add: 'plus',
  arrowBack: 'arrow-left',
  arrowForward: 'arrow-right',
  attachFile: 'paperclip',
  calendarToday: 'calendar',
  call: 'phone',
  camera: 'camera',
  check: 'check',
  close: 'x',
  delete: 'trash',
  download: 'download',
  edit: 'pencil',
  error: 'alert-circle',
  event: 'calendar-event',
  fastForward: 'player-track-next',
  favorite: 'heart',
  favoriteOff: 'heart-off',
  folder: 'folder',
  help: 'help-circle',
  home: 'home',
  info: 'info-circle',
  locationOn: 'map-pin',
  lock: 'lock',
  lockOpen: 'lock-open',
  mail: 'mail',
  menu: 'menu-2',
  moreHoriz: 'dots',
  moreVert: 'dots-vertical',
  notifications: 'bell',
  notificationsOff: 'bell-off',
  payment: 'credit-card',
  person: 'user',
  phone: 'phone',
  photo: 'photo',
  play: 'player-play',
  print: 'printer',
  refresh: 'refresh',
  rewind: 'player-track-prev',
  search: 'search',
  send: 'send',
  settings: 'settings',
  share: 'share',
  shoppingCart: 'shopping-cart',
  skipNext: 'player-skip-forward',
  skipPrevious: 'player-skip-back',
  star: 'star',
  starHalf: 'star-half',
  starOff: 'star-off',
  stop: 'player-stop',
  upload: 'upload',
  visibility: 'eye',
  visibilityOff: 'eye-off',
  volumeDown: 'volume-2',
  volumeMute: 'volume-3',
  volumeOff: 'volume-off',
  volumeUp: 'volume',
  warning: 'alert-triangle',
};

/** Drawn for this package. Tabler's pause is two outlined bars; this one is two lines. */
export const OWN = {
  pause: 'M9 5v14M15 5v14',
};

/** The `<path>`s of a Tabler outline icon as one `d`, without the empty box around them. */
export function tablerPath(name) {
  const svg = readFileSync(require.resolve(`@tabler/icons/outline/${name}.svg`), 'utf8');
  const shapes = [...svg.matchAll(/<(path|circle|ellipse|line|polygon|polyline|rect)\b[^>]*>/g)];
  const paths = shapes.filter(([tag]) => !tag.includes('d="M0 0h24v24H0z"')).map(([tag, shape]) => {
    const d = / d="([^"]+)"/.exec(tag)?.[1];
    // A path that starts with a relative move would start where the one before it ended.
    if (shape !== 'path' || !d?.startsWith('M')) throw new Error(`${name}: cannot join ${tag}`);
    return d;
  });
  if (paths.length === 0) throw new Error(`${name}: no paths`);
  return paths.join('');
}

/** The text of src/icon-paths.ts. */
export function iconPathsSource() {
  // Pinned to one version, and @tabler/icons does not export its package.json.
  const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).devDependencies['@tabler/icons'];
  const paths = { ...Object.fromEntries(Object.entries(TABLER).map(([name, icon]) => [name, tablerPath(icon)])), ...OWN };
  const lines = Object.keys(paths).sort().map((name) => `  ${name}: '${paths[name]}',`);
  return `// Written by scripts/icons.mjs. Do not edit.
// All but ${Object.keys(OWN).join(', ')}: Tabler Icons ${version} (https://tabler.io/icons), MIT License,
// Copyright (c) 2020-2026 Paweł Kuna. The licence is in THIRD-PARTY.txt.
export const ICON_PATHS: Readonly<Record<string, string>> = {
${lines.join('\n')}
};
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('../src/icon-paths.ts', import.meta.url), iconPathsSource());
}
