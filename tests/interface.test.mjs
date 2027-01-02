// The parts of the interface that need no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { data, newGame } from './helpers.mjs';
import { placement, MIX } from '../src/engine/audio.js';
import { SCENES, compose } from '../src/engine/music.js';
import { Rng } from '../src/core/rng.js';
import { THEMES } from '../src/game/levelgen.js';
import { nearest } from '../src/ui/gamepad.js';
import { readPrefs } from '../src/ui/settings.js';
import { TIPS } from '../src/ui/tips.js';
import { iconPath } from '../src/ui/icons.js';
import { ICONS } from '../src/engine/assets.js';
import { itemDef, itemKind, itemLook } from '../src/game/items.js';
import { Motes } from '../src/engine/motes.js';
import { Renderer, flatTexture } from '../src/engine/renderer.js';
import { Mover, STEP_TIME } from '../src/engine/movement.js';

test('a sound comes from its side, quieter and duller with distance', () => {
  const party = { x: 5, y: 5, dir: 0 };
  assert.deepEqual(placement(null, party), { gain: 1, pan: 0, dull: false });
  assert.ok(placement({ x: 7, y: 5 }, party).pan > 0.5, 'east is to the right when facing north');
  assert.ok(placement({ x: 7, y: 5 }, { ...party, dir: 2 }).pan < -0.5, 'and to the left when facing south');
  assert.ok(Math.abs(placement({ x: 5, y: 2 }, party).pan) < 1e-9);
  const near = placement({ x: 5, y: 4 }, party), far = placement({ x: 5, y: 0 }, party);
  assert.ok(near.gain > far.gain * 2 && !near.dull && far.dull);
});

test('every place has a score, and its phrases stay in the singable range', () => {
  for (const name of [...THEMES, 'title', 'town', 'victory']) {
    const spec = SCENES[name];
    assert.ok(spec, name);
    for (let seed = 1; seed < 40; seed++) {
      const { song, length } = compose(new Rng(seed), spec);
      assert.equal(length, 5 * 4 * spec.meter);
      for (const [at, notes] of song) {
        assert.ok(Number.isInteger(at) && at >= 0 && at < length);
        for (const [step] of notes) assert.ok(step >= -6 && step <= 16, `${name} seed ${seed}: step ${step}`);
      }
    }
  }
});

test('damaged preferences fall back one by one', () => {
  const p = readPrefs('{"music":7,"sfx":"loud","pace":"warp","text":"constructor","muted":true,"tips":0,"seenTips":["lift",3]}');
  assert.equal(p.music, 1);
  assert.equal(p.sfx, MIX.sfx);
  assert.equal(p.pace, 'normal');
  assert.equal(p.text, 'normal');
  assert.equal(p.muted, true);
  assert.equal(p.tips, true);
  assert.deepEqual(p.seenTips, ['lift']);
  for (const bad of [undefined, 'null', '{', '[]']) assert.equal(readPrefs(bad).pace, 'normal');
});

test('tips read a live dungeon without failing and have one name each', async () => {
  const g = await newGame();
  assert.equal(new Set(TIPS.map(([id]) => id)).size, TIPS.length);
  for (const L of [1, 4, 30, 80]) {
    g.enterLevel(L);
    for (let i = 0; i < 4; i++) {
      for (const [, when, text] of TIPS) { when(g); assert.ok(text.length < 170); }
      g.mover.place(g.mover.x, g.mover.y, (g.mover.dir + 1) & 3);
    }
  }
  const { lift } = (g.enterLevel(4), g.level.meta);
  g.mover.place(lift.x, lift.y, lift.dir);
  assert.ok(TIPS.find(([id]) => id === 'lift')[1](g));
});

test('every item has a painted picture, and a closer look never changes what it is', async () => {
  const { items } = (await data()).items;
  for (const key of Object.keys(items)) {
    assert.ok(ICONS.includes(itemKind(key)) && ICONS.includes(itemLook(key)), `${key}: ${itemLook(key)}`);
  }
  const look = (name) => itemLook(Object.keys(items).find((key) => itemDef(key).name === name));
  assert.deepEqual(['Iron Battle Axe', 'Steel Dagger', 'Crystal Wand', "Mage's Robe", 'Steel Longsword'].map(look), ['axe', 'dagger', 'wand', 'robe', 'weapon']);
});

test('controller focus moves to the nearest button in that direction', () => {
  const box = (left, top) => ({ left, top, width: 40, height: 20 });
  const grid = [box(0, 0), box(60, 0), box(0, 40), box(60, 40)];
  assert.equal(nearest(grid[0], grid, 'right'), 1);
  assert.equal(nearest(grid[0], grid, 'down'), 2);
  assert.equal(nearest(grid[3], grid, 'up'), 1);
  assert.equal(nearest(grid[0], grid, 'left'), -1);
});

test('new symbols are drawn', () => { for (const k of ['lift', 'pit', 'gear']) assert.ok(iconPath(k)); });

test('step speed scales movement, and instant steps finish on the next frame', async (t) => {
  t.after(() => { Mover.pace = 1; });
  const g = await newGame();
  g.enterLevel(1);
  for (const pace of [1.5, 1, 0]) {
    Mover.pace = pace;
    g.mover.turn(1);
    assert.ok(g.mover.busy);
    g.mover.update(pace ? STEP_TIME * pace : 0.001);
    assert.equal(g.mover.busy, false);
    assert.ok(Number.isFinite(g.mover.ca));
  }
});

test('motes float in front of walls, never through them, and crumbling creatures thin out', async () => {
  const g = await newGame();
  g.enterLevel(4);
  const R = new Renderer(160, 100), tex = flatTexture(120, 110, 100), clear = flatTexture(0, 0, 0, 0);
  R.setTextures({ wall: tex, walls: [tex, tex], floor: tex, ceil: tex, plate: clear, pit: clear, doors: {}, decor: {}, fog: [0, 0, 0] });
  const body = flatTexture(255, 0, 0, 255, 64, 64);
  const [fx, fy] = g.mover.target(0);
  const paint = (sprites) => { R.render(g.level, g.mover, sprites); return Uint32Array.from(R.buf); };
  const empty = paint([]);
  const count = (dissolve) => {
    const px = paint([{ kind: 'monster', ref: {}, x: fx + 0.5, y: fy + 0.5, tex: body, h: 0.8, dissolve }]);
    return px.reduce((n, v) => n + ((v & 255) > 2 * (v >>> 8 & 255)), 0);   // the body is red, the stone is not
  };
  const whole = count(0), half = count(0.5), gone = count(1);
  assert.ok(whole > half * 1.3 && half > gone, `${whole} ${half} ${gone}`);
  const motes = new Motes();
  motes.setTheme('forge');
  paint([]);
  const nearest0 = Float32Array.from(R.depth);
  let drawn = 0;
  for (let i = 0; i < 50; i++) {
    R.buf.set(empty);
    motes.draw(R, g.mover, i * 0.3);
    for (let k = 0; k < empty.length; k++) if (R.buf[k] !== empty[k]) { drawn++; assert.ok(nearest0[k] > 0.35); }
  }
  assert.ok(drawn > 100);
});
