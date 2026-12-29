import test from 'node:test';
import assert from 'node:assert/strict';
import { Level, N, S, E } from '../src/engine/grid.js';
import { directions, landmarks, knownRoute, validWaypoint } from '../src/game/navigation.js';
import { mapBounds, pointAt } from '../src/ui/map.js';
import { serialize, deserialize } from '../src/game/save.js';
import { newGame } from './helpers.mjs';

function hallway() {
  const lv = new Level(10, 7);
  for (let x = 1; x <= 8; x++) {
    lv.setOpen(x, 3);
    lv.seen[lv.idx(x, 3)] = 1;
  }
  return { lv, p: { x: 1, y: 3 }, goal: { x: 8, y: 3 } };
}

test('map routing cannot cross unexplored tiles, locks, gates, traps or stairs', () => {
  const { lv, p, goal } = hallway();
  const tile = lv.ensureCell(4, 3);
  lv.seen[lv.idx(4, 3)] = 0;
  assert.equal(knownRoute(lv, p, goal), null);
  lv.seen[lv.idx(4, 3)] = 1;
  for (const [key, value] of [['door', { locked: true }], ['gate', { target: 0 }], ['plate', { armed: true }], ['stairs', 'down']]) {
    tile[key] = value;
    assert.equal(knownRoute(lv, p, goal), null, key);
    assert.equal(knownRoute(lv, p, { x: 4, y: 3 }).length, 3, 'can approach the obstacle');
    delete tile[key];
  }
  tile.door = { locked: false, open: 0 };
  assert.equal(directions(goal, knownRoute(lv, p, goal)), 'East · 7 steps');
  tile.plate = { armed: true };
  for (let x = 3; x <= 5; x++) { lv.setOpen(x, 2); lv.seen[lv.idx(x, 2)] = 1; }
  const route = knownRoute(lv, p, goal);
  assert.equal(route.length, 9);
  assert.ok(route.every(c => c.x !== 4 || c.y !== 3));
  tile.plate.hidden = true;
  assert.equal(knownRoute(lv, p, goal).length, 7, 'no clues about hidden traps');
});

test('wall landmarks route to the usable side and give the final facing', () => {
  const { lv, p } = hallway();
  const lever = lv.setFace(6, 2, S, { kind: 'lever', on: false });
  assert.deepEqual(landmarks(lv), []);
  lv.seen[lv.idx(6, 2)] = 1;
  const [pin] = landmarks(lv);
  assert.equal(pin.dir, N);
  assert.equal(knownRoute(lv, p, pin).length, 5);
  assert.equal(directions(pin, knownRoute(lv, pin, pin)), 'Face North');
  assert.equal(validWaypoint(lv, { ...pin, dir: E }), false);
  lever.on = true;
  assert.equal(landmarks(lv)[0].spent, true);
});

test('seeing a shut door does not record the treasure behind it', async () => {
  const g = await newGame();
  const { lv, p } = hallway();
  g.level = lv;
  g.mover.place(p.x, p.y, E);
  lv.seen.fill(0);
  lv.ensureCell(3, 3).door = { locked: true, open: 0 };
  lv.ensureCell(4, 3).chest = { opened: false };
  g.markSeen(['2,3', '3,3']);
  assert.deepEqual(landmarks(lv).map(m => m.kind), ['lock']);
  assert.equal(lv.seen[lv.idx(4, 3)], 0);
  assert.equal(validWaypoint(lv, { x: 4, y: 3 }), false);
});

test('waypoints stay on their own floor and invalid or missing pins are discarded on load', async () => {
  const g = await newGame();
  g.enterLevel(1);
  const point = { x: g.mover.x, y: g.mover.y };
  g.level.waypoint = point;
  g.enterLevel(2);
  assert.equal(g.level.waypoint, null);
  const s = JSON.parse(serialize(g));
  delete s.levels[1][1].waypoint;
  deserialize(g, s);
  assert.equal(g.level.waypoint, null);
  g.enterLevel(1);
  assert.deepEqual(g.level.waypoint, point);
  s.levels[0][1].waypoint = { x: -1, y: 0 };
  deserialize(g, s);
  assert.equal(g.levels.get(1).waypoint, null);
});

test('map bounds fit sparse rectangular levels and the close-up centers on the party', () => {
  const lv = new Level(26, 44), p = { x: 2, y: 41 };
  assert.equal(mapBounds(lv, p).span, 11);
  lv.seen[lv.idx(24, 2)] = 1;
  const { ox, oy, span } = mapBounds(lv, p);
  assert.ok(ox <= p.x && oy <= 2 && ox + span > 24 && oy + span > p.y);
  assert.deepEqual(mapBounds(lv, p, 15), { ox: -5, oy: 34, span: 15 });
});

test('clicks on a shared wall select the closest of its two faces', () => {
  const marks = [{ x: 7, y: 11, dir: S }, { x: 7, y: 13, dir: N }];
  assert.deepEqual(pointAt(marks, 7.5, 12.2), marks[0]);
  assert.deepEqual(pointAt(marks, 7.5, 12.8), marks[1]);
  assert.deepEqual(pointAt(marks, 7.5, 11.5), { x: 7, y: 11 });
});
