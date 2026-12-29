// Small inline symbols in the same ink as their labels.
const paths = {
  medicine: 'M4 6h16l2 4v11H2V10l2-4Zm5 0V3h6v3M12 10v7m-3.5-3.5h7',
  up: 'M4 14l8-9 8 9M4 20l8-9 8 9',
  down: 'M4 4l8 9 8-9M4 10l8 9 8-9',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  key: 'M12 8a5 5 0 1 1 5 5 5 5 0 0 1-5-5ZM14 11 4 21M6 19l-3-3m6 0-3-3',
  gate: 'M3 4h18M3 12h18M6 4v16m6-16v16m6-16v16',
  chest: 'M2 10Q2 5 7 5h10q5 0 5 5v10H2zM2 12h20m-10-2v5',
  trap: 'M12 3 2 21h20zM12 10v4m0 3v1',
  loot: 'M12 2v20M3 7l18 10M3 17 21 7',
  lever: 'M4 20h16M12 20l5-12m-2-3a3 3 0 1 1 6 0 3 3 0 1 1-6 0Z',
  button: 'M4 4h16v16H4zM9 9h6v6H9z',
  pin: 'M5 10a7 7 0 1 1 14 0c0 4-7 12-7 12S5 14 5 10Zm4 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z',
  door: 'M5 21V3h14v18M3 21h18M9 12h1',
  shield: 'M12 2 3 5v6c0 5 4 9 9 11 5-2 9-6 9-11V5zM12 5v14m-6-11 6-2 6 2',
  sword: 'M4 21l6-6m-5-2 7 7M9 14 19 4l3-1-1 4-10 10M3 19l2 2M10 6 7 3 3 2l1 4 3 3m8 6 6 6m-8-2 6-6',
  book: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
  load: 'M4 9V4h16v5M3 13h5l2 3h4l2-3h5v8H3zM12 1v11m-3-3 3 3 3-3',
  play: 'M6 3v18l15-9zM10 10v4l4-2z',
  music: 'M2 9h5l5-5v16l-5-5H2zM16 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M2 9h5l5-5v16l-5-5H2zM16 9l6 6m0-6-6 6',
  art: 'M2 4h20v16H2zM2 17l6-7 5 5 4-4 5 5M15 8a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 1 1 3.2 0',
  bag: 'M9 6V3h6v3M5 12V9q0-3 3-3h8q3 0 3 3v12H5v-9zm0 1H2v7h3m14-7h3v7h-3M5 9l7 4 7-4m-7 3v3m-4 3h8',
  map: 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6-12v15',
  menu: 'M3 6h18M3 12h18M3 18h18',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM17 7l-3 7-7 3 3-7 7-3Zm-7 3 4 4',
  gold: 'M2 14a6 2 0 1 0 12 0 6 2 0 1 0-12 0v5a6 2 0 1 0 12 0v-5M2 16.5a6 2 0 1 0 12 0M10 5a6 2 0 1 0 12 0 6 2 0 1 0-12 0v6m12-6v11q0 2-6 2m-6-9q6 3 12 0m-7 5q7 0 7-2',
  gem: 'M12 2 5 9l7 13 7-13zM5 9h14m-7-7L9 9l3 13 3-13-3-7',
  town: 'M2 10l10-8 10 8M5 8v13h14V8M10 21v-8h4v8',
  hearth: 'M12 2c1 5-6 7-5 12l-3-4c-5 17 22 16 16-3l-3 4c0-4-2-7-5-9Zm0 19q-5-2 0-8 6 6 0 8Z',
  store: 'M2 10l3-7h14l3 7q-2 5-5 0-2 5-5 0-2 5-5 0-2 5-5 0ZM4 12v9h16v-9m-11 9v-6h6v6',
  shrine: 'M12 1l2 7 7 3-7 2-2 7-2-7-7-2 7-3zM4 17v5h16v-5',
  hut: 'M8 2h8m-6 0v7L3 19q-1 3 3 3h12q4 0 3-3L14 9V2M7 14q5-3 10 0',
  elara: 'M5 18H2V5q0-3 3-3h14q3 0 3 3v2h-5V5q0-3 2-3M5 6v15q0 1 3 1h10q3 0 3-3v-1H9v2m8-13v11M8 9h6m-6 4h4',
  tower: 'M4 3h3v3h3V3h4v3h3V3h3v6l-3 2 2 10H5l2-10-3-2zM7 11h10m-5 4v3',
  lift: 'M4 22V9q0-7 8-7t8 7v13zM9 22V6m6 16V6M4 13h16M12 9l-2 2m2-2 2 2m-4 5 2 2 2-2',
  pit: 'M3 12a9 6 0 1 0 18 0 9 6 0 1 0-18 0M12 9v7m-3-3 3 3 3-3',
  gear: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M19 5l-3 3m-8 8-3 3',
  descend: 'M3 22V10a9 9 0 0 1 18 0v12H3ZM7 22V11a5 5 0 1 1 10 0v11M7 18h10m-10-3h10',
};

export const iconPath = name => paths[name];
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('symbol');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
