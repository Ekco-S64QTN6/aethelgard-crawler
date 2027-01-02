// Player preferences, kept apart from saves so they follow the player and not
// the party. Anything unreadable or out of range falls back to its default.
import { h } from './dom.js';
import { MIX } from '../engine/audio.js';
import { Mover } from '../engine/movement.js';
import { DIFFICULTIES } from '../game/game.js';

const KEY = 'aethelgard-crawler-prefs';
const PACES = { calm: ['Calm', 1.5], normal: ['Normal', 1], quick: ['Quick', 0.6], instant: ['Instant', 0] };
const SIZES = { small: ['Small', 0.9], normal: ['Normal', 1], large: ['Large', 1.15], huge: ['Largest', 1.3] };
const DEFAULTS = { classic: false, muted: false, ...MIX, pace: 'normal', text: 'normal', brightness: 1, shake: true, motes: true, tips: true, seenTips: [] };

export function readPrefs(text) {
  let saved = {};
  try { saved = JSON.parse(text || '{}') || {}; } catch { /* damaged */ }
  const p = { ...DEFAULTS, seenTips: [] };
  for (const k of ['classic', 'muted', 'shake', 'motes', 'tips']) if (typeof saved[k] === 'boolean') p[k] = saved[k];
  for (const k of Object.keys(MIX)) if (Number.isFinite(saved[k])) p[k] = Math.max(0, Math.min(1, saved[k]));
  if (Number.isFinite(saved.brightness)) p.brightness = Math.max(0.6, Math.min(2, saved.brightness));
  if (Object.hasOwn(PACES, saved.pace)) p.pace = saved.pace;
  if (Object.hasOwn(SIZES, saved.text)) p.text = saved.text;
  if (Array.isArray(saved.seenTips)) p.seenTips = saved.seenTips.filter((t) => typeof t === 'string');
  return p;
}

export function loadPrefs() {
  try { return readPrefs(localStorage.getItem(KEY)); } catch { return readPrefs(); }
}

export function savePrefs(prefs) {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
}

export function applyPrefs(prefs) {
  Mover.pace = PACES[prefs.pace][1];
  document.documentElement.style.setProperty('--scale', SIZES[prefs.text][1]);
}

export function settingsPanel(ui, onDifficulty) {
  const { prefs, audio, game } = ui;
  const change = () => { applyPrefs(prefs); savePrefs(prefs); };
  const slider = (key, label) => {
    const out = h('output', {}, Math.round(prefs[key] * 100) + '%');
    return h('label', { class: 'setting' }, h('span', {}, label),
      h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(prefs[key] * 100), 'aria-label': label + ' volume',
        oninput: (e) => {
          prefs[key] = Number(e.target.value) / 100;
          out.textContent = e.target.value + '%';
          audio.setVolume(key, prefs[key]);
          change();
        },
        onchange: () => { if (key === 'sfx') audio.play('coin'); } }), out);
  };
  const choice = (key, label, options) => h('label', { class: 'setting' }, h('span', {}, label),
    h('select', { onchange: (e) => { prefs[key] = e.target.value; change(); } },
      ...Object.entries(options).map(([id, [name]]) => h('option', { value: id, selected: prefs[key] === id }, name))));
  const toggle = (key, label, note, after) => h('label', { class: 'setting' }, h('span', {}, label, note && h('small', {}, note)),
    h('input', { type: 'checkbox', checked: prefs[key], onchange: (e) => { prefs[key] = e.target.checked; change(); after?.(); } }));
  const playing = game.party.length > 0 && ['town', 'dungeon'].includes(game.mode);
  return h('div', { class: 'settings-grid' },
    h('section', {}, h('h3', {}, 'Sound'),
      slider('music', 'Music'), slider('sfx', 'Effects'), slider('ambience', 'Ambience'),
      h('label', { class: 'setting' }, h('span', {}, 'Sound on'),
        h('input', { type: 'checkbox', checked: !audio.muted, onchange: () => ui.toggleMute() }))),
    h('section', {}, h('h3', {}, 'View'),
      h('label', { class: 'setting' }, h('span', {}, 'Torchlight', h('small', {}, 'How far into the dark you see.')),
        h('input', { type: 'range', min: 60, max: 200, step: 10, value: Math.round(prefs.brightness * 100), 'aria-label': 'Torchlight',
          oninput: (e) => { prefs.brightness = Number(e.target.value) / 100; e.target.nextSibling.textContent = e.target.value + '%'; ui.floorMap = null; change(); } }),
        h('output', {}, Math.round(prefs.brightness * 100) + '%')),
      choice('text', 'Text size', SIZES),
      choice('pace', 'Step speed', PACES),
      toggle('motes', 'Dust and embers'),
      toggle('shake', 'Screen shake'),
      toggle('tips', 'Tips', 'Short hints the first time something new appears.', () => { if (prefs.tips) { prefs.seenTips = []; savePrefs(prefs); } })),
    playing && h('section', { class: 'wide' }, h('h3', {}, 'Difficulty'),
      h('div', { class: 'grid-btns' }, ...Object.entries(DIFFICULTIES).map(([id, d]) => h('button', {
        class: game.flags.difficulty === id ? 'on' : '', 'aria-pressed': String(game.flags.difficulty === id),
        onclick: () => { game.flags.difficulty = id; onDifficulty(); },
      }, d.name, h('small', {}, d.desc))))));
}
