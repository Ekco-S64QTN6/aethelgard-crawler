// The trailer's stage, inside the game's own page: the shot list, the camera, the cards and the sound.
// film.mjs opens a fresh game for each shot, calls begin() and then step() once a frame.
import { DX, DY } from '/src/engine/grid.js';
import { Mover } from '/src/engine/movement.js';
import { Music, SCENES } from '/src/engine/music.js';
import { placement } from '/src/engine/audio.js';
import { makeMonster } from '/src/game/monsters.js';
import { addToPack, maxHp, maxMp } from '/src/game/party.js';
import { SHOTS } from './shots.mjs';

export { SHOTS };
const ui = window.__aethelgard, g = ui.game;
const style = document.createElement('style');
style.textContent = `
  #film { position: fixed; inset: 0; z-index: 90; pointer-events: none; overflow: hidden; font-family: var(--display); color: #e9dcc3; }
  #film > * { position: absolute; }
  #film .paint { inset: -2%; background: center / cover; }
  #film .dark { inset: 0; background: #000; }
  #film .vignette { inset: 0; box-shadow: inset 0 0 20vw #000, inset 0 0 6vw #000c; }
  #film .caption { left: 0; right: 0; text-align: center; font-size: 46px; letter-spacing: .09em; text-shadow: 0 2px 10px #000, 0 0 50px #000, 0 0 90px #000; }
  #film .place { left: 84px; bottom: 74px; font-size: 34px; letter-spacing: .14em; text-shadow: 0 2px 8px #000, 0 0 40px #000; }
  #film .place::before { content: ''; display: block; width: 90px; border-top: 2px solid #b08f5c; margin-bottom: 14px; }
  body.bare :is(#head, #bar, #survey, #party, #tip, #banner, #bearing, #encounter, #flank, .impact) { display: none !important; }
  body.bare #app { padding: 0; max-width: none; grid-template: 'view' 1fr / 1fr; }
  body.bare #view-wrap { border: 0; }
  body.bare #view-wrap::after { display: none; }
  body.quiet #banner { display: none !important; }
  body.close #panel { zoom: 1.4; }
`;
document.head.append(style);
const root = document.createElement('div');
root.id = 'film';
document.body.append(root);
const add = (cls, text = '') => { const el = document.createElement('div'); el.className = cls; el.innerHTML = text; root.append(el); return el; };

export const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const mix = (a, b, k) => a + (b - a) * k;
let shot, time = 0, each = [], cues = [], sounds = [], camera = null;

// Everything a shot can use.
export const stage = {
  ui, g, DX, DY, add,
  get time() { return time; },
  each(fn) { each.push(fn); },
  at(t, fn) { cues.push([t, fn]); },
  // A cue for the sound alone.
  sound(t, name, vol = 1, rate = 1) { sounds.push([t, name, vol, rate, 0, false]); },
  bare() { document.body.classList.add('bare'); ui.fitView(); },
  quiet() { document.body.classList.add('quiet'); },
  fade(into, out) {
    const el = add('dark');
    each.push((t) => { el.style.opacity = Math.max(into ? 1 - ease(t / into) : 0, out ? ease((t - shot.seconds + out) / out) : 0); });
  },
  // A painting the camera drifts over. from, to: [scale, x%, y%].
  paint(name, from, to) {
    const el = add('paint');
    el.style.backgroundImage = `url(/assets/art/scenes/${name}.webp)`;
    each.push((t) => { const k = t / shot.seconds, [s, x, y] = from.map((v, i) => mix(v, to[i], k)); el.style.transform = `translate(${x}%, ${y}%) scale(${s})`; });
    add('vignette');
    return el;
  },
  // The camera closes in on the page itself. from, to: [scale, x%, y%].
  push(from, to) {
    each.push((t) => { const [s, x, y] = from.map((v, i) => mix(v, to[i], t / shot.seconds)); document.body.style.transform = `translate(${x}%, ${y}%) scale(${s})`; });
  },
  card(text, from, to, top = '78%') {
    const el = add('caption', text);
    el.style.top = top;
    each.push((t) => { el.style.opacity = Math.min(ease((t - from) / 0.7), 1 - ease((t - to + 0.5) / 0.5)); el.style.letterSpacing = 0.09 + 0.012 * (t - from) + 'em'; });
  },
  place(text) {
    const el = add('place', text);
    each.push((t) => { el.style.opacity = Math.min(ease((t - 0.15) / 0.4), 1 - ease((t - shot.seconds + 0.3) / 0.3)); });
  },
  // A real floor, its creatures and chests gone from the scene unless the shot brings its own.
  floor(L, { seed = 7, empty = true, level = 1 } = {}) {
    g.seed = seed;
    g.levels.clear();
    g.enterLevel(L);
    if (empty) {
      g.level.monsters = [];
      for (const c of g.level.cells.values()) { delete c.chest; c.items = []; }
    }
    for (const c of g.party) if (level > 1) { c.level = level; c.baseHp += (level - 1) * 6; c.hp = maxHp(c, g.data); c.mp = maxMp(c); }
    ui.setTheme(g.level.meta.theme);
    for (const el of document.querySelectorAll('#log li')) el.remove();
    return g.level;
  },
  pack(c, key) { addToPack(c, key, 1); },
  // Nobody dies on film.
  safe() { each.push(() => { for (const c of g.party) c.hp = Math.max(c.hp, Math.ceil(maxHp(c, g.data) * 0.45)); }); },
  stand(x, y, d) { g.mover.place(x, y, d); g.markSeen(); },
  // Straight runs of open floor: [x, y, direction, length]. The narrow, long and well furnished ones first.
  halls(min) {
    const lv = g.level, out = [];
    const free = (x, y) => !lv.isSolid(x, y) && !lv.barrierAt(x, y) && !lv.cell(x, y)?.stairs && !lv.cell(x, y)?.pit && !lv.cell(x, y)?.plate;
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) for (let d = 0; d < 4; d++) {
      let n = 0, rich = 0, walls = 0;
      while (free(x + DX[d] * n, y + DY[d] * n)) {
        for (const s of [1, 3]) { const e = (d + s) & 3, f = lv.face(x + DX[d] * n, y + DY[d] * n, e); if (n < 6 && lv.isSolid(x + DX[d] * n + DX[e], y + DY[d] * n + DY[e])) walls++; if (f) rich += { crystal: 3, sconce: 2 }[f.kind] || 0.5; }
        n++;
      }
      if (n >= min && !free(x - DX[d], y - DY[d])) out.push([x, y, d, n, rich + Math.min(n, 9) * 0.3 + walls * 0.7]);
    }
    return out.sort((a, b) => b[4] - a[4]);
  },
  // Where to stand before a wall fitting: [x, y, direction].
  before(kind, n = 0) {
    const all = [...g.level.faces].filter(([, f]) => f.kind === kind).map(([k]) => k.split(',').map(Number));
    return all[n];
  },
  creature(key, x, y, opts = {}) {
    const m = makeMonster(g.data, key, x, y, g.L, { name: opts.name, guardian: opts.guardian });
    Object.assign(m, { dir: (g.mover.dir + 2) & 3, tMove: 1e9 }, opts);
    g.level.monsters.push(m);
    return m;
  },
  // A glide through the floor, free of the steps: [[second, x, y, angle in quarter turns], ...], smooth through every point.
  glide(points) {
    camera = (t) => {
      const m = g.mover;
      let i = points.findIndex((p) => p[0] > t);
      if (i < 0) i = points.length;
      const at = (j) => points[Math.max(0, Math.min(points.length - 1, j))];
      const [a, b] = [at(i - 1), at(i)], k = b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0;
      const slope = (p, n, j) => (n[0] > p[0] ? (n[j] - p[j]) / (n[0] - p[0]) : 0);
      const value = (j) => {
        const d = b[0] - a[0], s0 = slope(at(i - 2), b, j) * d, s1 = slope(a, at(i + 1), j) * d;
        return (2 * k ** 3 - 3 * k * k + 1) * a[j] + (k ** 3 - 2 * k * k + k) * s0 + (3 * k * k - 2 * k ** 3) * b[j] + (k ** 3 - k * k) * s1;
      };
      [m.cx, m.cy, m.ca] = [value(1), value(2), value(3) * Math.PI / 2];
      m.x = Math.floor(m.cx);
      m.y = Math.floor(m.cy);
      m.dir = ((Math.round(value(3)) % 4) + 4) & 3;
      g.markSeen();
    };
  },
  // A glide along a hall, from `from` squares into it to `to`.
  along([x, y, d], from, to, sway = 0) {
    const P = (k, a = 0, side = 0) => [x + 0.5 + DX[d] * k + DX[(d + 1) & 3] * side, y + 0.5 + DY[d] * k + DY[(d + 1) & 3] * side, d + a];
    stage.glide([[0, ...P(from, sway, -0.12)], [shot.seconds / 2, ...P((from + to) / 2, 0, 0.05)], [shot.seconds, ...P(to, -sway * 0.6, 0)]]);
  },
  steps(list, pace = 1.25) {
    Mover.pace = pace;
    for (const [t, k] of list) stage.at(t, () => g.command({ f: { move: 0 }, R: { move: 1 }, b: { move: 2 }, L: { move: 3 }, l: { turn: -1 }, r: { turn: 1 } }[k]));
  },
};

export async function begin(name) {
  shot = SHOTS.find((s) => s.name === name);
  g.demo = true;
  ui.prefs.tips = false;
  ui.prefs.shake = true;
  ui.sharp = 1;
  ui.prefs.brightness = 1.2;   // video swallows the dark
  ui.pace = () => {};   // always at full sharpness
  ui.audio.play = (n, { vol = 1, rate = 1, at = null, listener = null, tread = null } = {}) => {
    const p = listener ? placement(at, listener) : placement(null);
    sounds.push([time, n, vol * p.gain, rate * ({ giant: 0.5, dragon: 0.5, construct: 0.55, beast: 1.25, insect: 1.7, ooze: 0.75, undead: 0.85, demon: 0.7 }[tread] || 1), p.pan, p.dull]);
  };
  const build = ui.buildSprites.bind(ui);
  ui.buildSprites = () => { camera?.(time); return build(); };
  await shot.run(stage, shot);
  await document.fonts.ready;
  await Promise.all([...root.querySelectorAll('.paint, .face')].map((el) => { const i = new Image(); i.src = getComputedStyle(el).backgroundImage.slice(5, -2); return i.decode().catch(() => {}); }));
  window.__clock.hold();
  await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
  await new Promise((r) => { const i = setInterval(() => { clearInterval(i); r(); }, 120); });
  for (const fn of each) fn(0);
}

export function step(ms) {
  for (const c of cues) if (!c[2] && c[0] <= time) { c[2] = true; c[1](); }
  window.__clock.step(ms);
  time += ms / 1000;
  for (const fn of each) fn(time);
}

export const sounds_ = () => sounds;
export { sounds_ as sounds };

// The whole sound: the game's own score on the trailer's plan, and every sound the game made while it was filmed.
export async function score(events, length) {
  const { PLAN } = await import('./shots.mjs');
  const rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil(length * rate), rate);
  const out = ctx.createDynamicsCompressor();
  Object.assign(out.threshold, { value: -10 });
  Object.assign(out.ratio, { value: 6 });
  out.connect(ctx.destination);
  const bus = ctx.createGain();
  bus.gain.value = 0.62;
  bus.connect(out);
  for (const p of PLAN) {
    SCENES['film' + p.at] = p.spec;
    const m = new Music(ctx, bus), end = p.at + p.seconds;
    m.begin('film' + p.at, p.seed, p.at);
    m.out.gain.setValueAtTime(0.0001, Math.max(0, p.at - 0.01));
    m.out.gain.linearRampToValueAtTime(p.gain, p.at + (p.rise || 0.02));
    m.out.gain.setValueAtTime(p.gain, end);
    m.out.gain.setTargetAtTime(0, end, p.tail || 0.25);
    m.level = p.danger || 0;
    m.danger.gain.value = m.level ? 0.75 + m.level * 0.2 : 0;
    while (m.next < end - 0.02) {
      const s = p.danger_at?.find(([t]) => Math.abs(t + p.at - m.next) < 0.05);
      if (s) { m.level = s[1]; m.danger.gain.setValueAtTime(0.75 + m.level * 0.2, m.next); }
      m.eighth(m.tick, m.next);
      m.next += 30 / p.spec.bpm;
      m.tick++;
    }
  }
  const sfx = ctx.createGain();
  sfx.gain.value = 0.5;
  sfx.connect(out);
  const files = new Map();
  for (const [t, name, vol, speed, pan, dull] of events) {
    const src = ui.audio.sfxMap[name];
    if (!src || t >= length) continue;
    if (!files.has(src)) files.set(src, await ctx.decodeAudioData(await (await fetch('/assets/' + src)).arrayBuffer()));
    const s = ctx.createBufferSource(), v = ctx.createGain(), side = ctx.createStereoPanner();
    s.buffer = files.get(src);
    s.playbackRate.value = speed;
    v.gain.value = vol;
    side.pan.value = pan;
    let node = s;
    if (dull) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; node = node.connect(lp); }
    node.connect(side).connect(v).connect(sfx);
    s.start(t);
  }
  const wave = await ctx.startRendering(), n = wave.length, data = new DataView(new ArrayBuffer(44 + n * 4));
  const put = (at, s) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); data.setUint32(4, 36 + n * 4, true); put(8, 'WAVEfmt ');
  [[16, 16, 4], [20, 1, 2], [22, 2, 2], [24, rate, 4], [28, rate * 4, 4], [32, 4, 2], [34, 16, 2]].forEach(([at, v, b]) => (b === 4 ? data.setUint32(at, v, true) : data.setUint16(at, v, true)));
  put(36, 'data'); data.setUint32(40, n * 4, true);
  const [l, r] = [wave.getChannelData(0), wave.getChannelData(1)], clip = (v) => Math.max(-1, Math.min(1, v)) * 32767;
  for (let i = 0; i < n; i++) { data.setInt16(44 + i * 4, clip(l[i]), true); data.setInt16(46 + i * 4, clip(r[i]), true); }
  const bytes = new Uint8Array(data.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32766) text += btoa(String.fromCharCode(...bytes.subarray(i, i + 32766)));
  return text;
}
