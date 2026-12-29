// The lift, pits, travel, difficulty, notice board, caravan and save format.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, data } from './helpers.mjs';
import { buildLevel, TOTAL_LEVELS } from '../src/game/levelgen.js';
import { makeMonster, canStrike, updateMonsters } from '../src/game/monsters.js';
import { serialize, deserialize, packBits, unpackBits } from '../src/game/save.js';
import { BOARD_SIZE, makeJob, postJobs, dropJob } from '../src/game/bounties.js';
import { caravanStock, caravanSold, caravanTier, spareGear } from '../src/game/shop.js';
import { canEquip, describeItem, itemDef } from '../src/game/items.js';
import { addToPack, maxHp } from '../src/game/party.js';
import { landmarks, knownRoute } from '../src/game/navigation.js';
import { DX, DY, ckey, opposite } from '../src/engine/grid.js';
import { FORWARD } from '../src/engine/movement.js';

const LIFT_FLOORS = [4, 8, 13, 18, 23, 28, 33, 38, 43, 48, 53, 58, 63, 68, 73, 78];
const calm = (g) => { g.level.monsters = g.level.monsters.filter((m) => m.guardian); };
function run(g, seconds) { for (let i = 0; i < seconds * 20 && g.mode === 'dungeon'; i++) g.update(0.05); }

test('every lift floor has one door, near the stairs, that shares no wall with anything else', async () => {
  for (const seed of [1, 7, 12345]) {
    const g = await newGame(seed);
    for (const L of LIFT_FLOORS) {
      g.enterLevel(L);
      const lv = g.level, { lift, start } = lv.meta;
      assert.ok(lift, `seed ${seed} level ${L}: no lift`);
      const doors = [...lv.faces.values()].filter((f) => f.kind === 'lift');
      assert.equal(doors.length, 1);
      const wx = lift.x + DX[lift.dir], wy = lift.y + DY[lift.dir];
      assert.equal(lv.face(wx, wy, opposite(lift.dir)).kind, 'lift');
      assert.ok(lv.isSolid(wx, wy) && !lv.isSolid(lift.x, lift.y));
      const near = lv.bfs(start.x, start.y, (x, y) => !lv.isSolid(x, y) && !lv.barrierAt(x, y))[lv.idx(lift.x, lift.y)];
      assert.ok(near >= 0 && near <= 6, `seed ${seed} level ${L}: lift ${near} steps away`);
      g.enterLevel(L, 'down');
      assert.equal([...lv.faces.values()].filter((f) => f.kind === 'lift').length, 1, 'a second visit builds no second lift');
    }
    g.enterLevel(6);
    assert.equal(g.level.meta.lift, undefined);
  }
});

test('the lift runs home and back, but not from across the room or beside an enemy', async () => {
  const g = await newGame();
  g.enterLevel(4); g.enterLevel(8);
  assert.deepEqual(g.liftRoutes(), [0, 4]);
  const { lift, start } = g.level.meta;
  let asked = 0;
  g.on('lift', () => asked++);
  calm(g);
  const away = g.level.openNeighbors(lift.x, lift.y).find(([x, y]) => !g.level.cell(x, y)?.stairs);
  g.mover.place(away[0], away[1], start.dir);
  assert.equal(g.rideLift(0), false);
  g.mover.place(lift.x, lift.y, lift.dir);
  assert.equal(g.action().label, 'Board the lift');
  g.action().run();
  assert.equal(asked, 1);
  const foe = makeMonster(g.data, 'goblin', away[0], away[1], 8);
  g.level.monsters.push(foe);
  assert.equal(g.rideLift(0), false);
  assert.equal(g.mode, 'dungeon');
  foe.alive = false;
  assert.equal(g.rideLift(13), false, 'an unknown stop');
  assert.ok(g.rideLift(0));
  assert.equal(g.mode, 'town');
  g.enterLevel(8, 'lift');
  assert.deepEqual([g.mover.x, g.mover.y, g.mover.dir], [lift.x, lift.y, opposite(lift.dir)]);
});

test('pits lie only in empty corners and never between the party and anything', async () => {
  const D = await data();
  let pits = 0;
  for (const seed of [1, 7, 12345]) for (let L = 1; L <= TOTAL_LEVELS; L++) {
    const lv = buildLevel(L, D, seed);
    const found = [...lv.cells].filter(([, c]) => c.pit);
    assert.ok(found.length <= 1);
    if (!found.length) continue;
    pits++;
    assert.ok(L > 3 && L < TOTAL_LEVELS);
    const [x, y] = found[0][0].split(',').map(Number);
    const { start } = lv.meta;
    const all = lv.bfs(start.x, start.y), around = lv.bfs(start.x, start.y, (a, b) => !lv.isSolid(a, b) && !(a === x && b === y));
    for (let i = 0; i < all.length; i++) assert.ok(all[i] < 0 || around[i] >= 0 || i === lv.idx(x, y), `seed ${seed} level ${L}: cut off`);
    assert.equal(lv.monsterAt(x, y), null);
    assert.deepEqual(Object.keys(found[0][1]).sort(), ['items', 'pit']);
    assert.equal(found[0][1].items.length, 0);
    for (let d = 0; d < 4; d++) {
      const f = lv.face(x + DX[d], y + DY[d], opposite(d));
      assert.ok(!f || f.kind === 'sconce', `seed ${seed} level ${L}: ${f?.kind} above a pit`);
    }
  }
  assert.ok(pits > 60, `only ${pits} pits in 228 floors`);
});

async function atPit(seed = 7) {
  const g = await newGame(seed);
  for (let L = 4; L < TOTAL_LEVELS; L++) {
    g.enterLevel(L);
    const spot = [...g.level.cells].find(([, c]) => c.pit)?.[0].split(',').map(Number);
    if (!spot) continue;
    calm(g);
    const [x, y, d] = g.level.openNeighbors(...spot)[0];
    g.mover.place(x, y, opposite(d));
    return { g, L, spot };
  }
}

test('a fall lands every hero alive on the next floor, on the near side of its locks', async () => {
  const { g, L } = await atPit();
  for (const c of g.party) c.hp = 2;
  assert.equal(g.action().label, 'Jump down');
  g.action().run();
  run(g, 0.4);
  assert.equal(g.L, L + 1);
  assert.ok(g.party.every((c) => c.alive && c.hp >= 1));
  const lv = g.level, { start } = lv.meta;
  const near = lv.bfs(start.x, start.y, (x, y) => !lv.isSolid(x, y) && !lv.cell(x, y)?.gate && !lv.cell(x, y)?.door?.locked);
  assert.ok(near[lv.idx(g.mover.x, g.mover.y)] >= 0);
  assert.ok(!lv.cell(g.mover.x, g.mover.y)?.pit);
  assert.equal(g.flags.stats.pits, 1);
});

test('creatures walk around a pit and nothing can be dropped into one', async () => {
  const { g, spot } = await atPit();
  const m = makeMonster(g.data, 'goblin', g.mover.x, g.mover.y, 5);
  g.level.monsters = [m];
  assert.equal(g.level.walkable(...spot), false);
  g.hand = { key: 'bandage', n: 1 };
  g.clickFloor(...spot);
  assert.equal(g.hand.key, 'bandage');
  assert.equal(landmarks(g.level).some((k) => k.kind === 'pit'), false, 'an unseen pit stays off the map');
  g.level.seen.fill(1);
  assert.ok(landmarks(g.level).some((k) => k.kind === 'pit'));
});

test('travel walks the known route, opens doors, faces the mark and yields to danger', async () => {
  const g = await newGame();
  g.enterLevel(1);
  g.level.monsters = [];
  g.level.cells.clear();
  g.level.faces.clear();
  for (let x = 2; x <= 9; x++) g.level.setOpen(x, 1);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 12; x++) g.level.seen[g.level.idx(x, y)] = 1;
  g.level.ensureCell(5, 1).door = { open: 0, target: 0, axis: 'y', tex: 'door_wood', locked: false };
  g.level.setFace(9, 0, 2, { kind: 'crystal', tex: 'crystal', strength: 0 });
  g.level.setWall(9, 0);
  g.mover.place(2, 1, 2);
  assert.equal(g.travel(), false, 'nowhere pinned');
  g.level.waypoint = { x: 9, y: 1, dir: 0 };
  assert.ok(knownRoute(g.level, g.mover, g.level.waypoint).length);
  assert.ok(g.travel());
  run(g, 6);
  assert.deepEqual([g.mover.x, g.mover.y, g.mover.dir], [9, 1, 0]);
  assert.equal(g.travelling, false);
  // Any command takes over at once.
  g.level.waypoint = { x: 2, y: 1 };
  g.travel();
  run(g, 0.5);
  g.command({ turn: 1 });
  assert.equal(g.travelling, false);
  run(g, 0.5);
  // So does a creature in the corridor.
  const at = g.mover.x;
  g.level.monsters = [makeMonster(g.data, 'goblin', 2, 1, 1, { guard: true })];
  g.travel();
  run(g, 5);
  assert.equal(g.travelling, false);
  assert.ok(g.mover.x > 2 && g.mover.x <= at);
});

test('travel stops in front of stairs instead of taking them', async () => {
  const g = await newGame();
  g.enterLevel(1);
  g.level.monsters = [];
  const { start } = g.level.meta;
  g.mover.place(start.x, start.y, start.dir);
  g.level.waypoint = { x: start.x + DX[opposite(start.dir)], y: start.y + DY[opposite(start.dir)] };
  assert.ok(g.travel());
  run(g, 2);
  assert.equal(g.L, 1);
  assert.equal(g.mode, 'dungeon');
  assert.equal(g.action().label, 'Ascend');
});

test('archers shoot along a clear corridor for less than a blow, and only once awake', async () => {
  const g = await newGame();
  g.enterLevel(1);
  for (let x = 3; x <= 7; x++) { g.level.setOpen(x, 5); g.level.cells.delete(ckey(x, 5)); }
  g.mover.place(3, 5, 1);
  const m = makeMonster(g.data, 'lich', 6, 5, 20);
  g.level.monsters = [m];
  assert.ok(m.shooter);
  assert.equal(canStrike(g.level, m, g.mover), false);
  m.awake = true;
  assert.ok(canStrike(g.level, m, g.mover));
  g.level.ensureCell(5, 5).door = { open: 0, target: 0, axis: 'y' };
  assert.equal(canStrike(g.level, m, g.mover), false, 'a closed door stops a bolt');
  g.level.cells.delete(ckey(5, 5));
  // It holds its ground instead of closing in.
  m.nextSpecial = 3; m.tAttack = 5;
  for (let i = 0; i < 60; i++) updateMonsters(g, 0.05);
  assert.equal(m.x, 6);
  m.atk = 60;
  const loss = (x) => {
    m.x = x;
    let total = 0;
    for (let i = 0; i < 400; i++) {
      for (const c of g.party) { c.baseHp = 5000; c.hp = 5000; }
      g.monsterAttacks(m);
      total += g.party.reduce((s, c) => s + 5000 - c.hp, 0);
    }
    return total;
  };
  const far = loss(6), close = loss(4);
  assert.ok(far < close * 0.72 && far > close * 0.48, `${far} against ${close}`);
});

test('difficulty changes how hard blows land and nothing about the dungeon', async () => {
  const hurt = {};
  for (const level of ['wanderer', 'adventurer', 'ironclad']) {
    const g = await newGame(9);
    g.startNew(g.party, 0, level);
    g.enterLevel(3);
    const m = makeMonster(g.data, 'ogre', g.mover.x + DX[g.mover.dir], g.mover.y + DY[g.mover.dir], 3);
    m.atk = 60;
    let total = 0;
    for (let i = 0; i < 500; i++) {
      for (const c of g.party) { c.alive = true; c.baseHp = 5000; c.hp = 5000; }
      g.monsterAttacks(m);
      total += g.party.reduce((s, c) => s + 5000 - c.hp, 0);
    }
    hurt[level] = total;
    hurt[level + 'map'] = JSON.stringify([...g.level.tiles]);
    assert.equal(JSON.parse(serialize(g)).flags.difficulty, level);
  }
  assert.ok(hurt.wanderer < hurt.adventurer * 0.8 && hurt.ironclad > hurt.adventurer * 1.2, JSON.stringify([hurt.wanderer, hurt.adventurer, hurt.ironclad]));
  assert.equal(hurt.wanderermap, hurt.ironcladmap);
});

test('the notice board counts deeds below and pays each job once, in Oakhaven', async () => {
  const g = await newGame(3);
  const board = g.flags.bounties;
  assert.equal(board.jobs.length, BOARD_SIZE);
  assert.equal(new Set(board.jobs.map((j) => j.type)).size, BOARD_SIZE, 'no two of a kind');
  assert.deepEqual(makeJob(g, 77), makeJob(g, 77), 'a reload cannot reroll a posting');
  board.jobs = [{ serial: 900, type: 'hunt', of: 'humanoid', n: 2, have: 0, gold: 50, xp: 20 }, { serial: 901, type: 'depth', floor: 5, place: 'x', n: 1, have: 0, gold: 5, xp: 5 }, { serial: 902, type: 'chest', n: 9, have: 0, gold: 5, xp: 5 }];
  g.enterLevel(1);
  assert.equal(g.claimJob(900), false);
  for (const key of ['goblin', 'skeleton', 'goblin', 'goblin']) {
    const m = makeMonster(g.data, key, 0, 0, 1);
    g.level.monsters.push(m);
    g.damageMonster(m, 9999, null);
  }
  assert.deepEqual(board.jobs.map((j) => j.have), [2, 0, 0]);
  assert.equal(g.claimJob(900), false, 'not from inside the dungeon');
  g.enterLevel(5);
  assert.equal(board.jobs[1].have, 1);
  g.goTown();
  const gold = g.gold;
  assert.ok(g.claimJob(900));
  assert.equal(g.gold, gold + 50);
  assert.equal(g.claimJob(900), false);
  assert.equal(board.jobs.length, BOARD_SIZE);
  const last = board.jobs[board.jobs.length - 1].serial;
  dropJob(g, last);
  assert.equal(board.jobs.length, BOARD_SIZE);
  assert.ok(!board.jobs.some((j) => j.serial === last));
});

test('every kind of job can be posted at every depth and its reward exists', async () => {
  const g = await newGame(11);
  for (const at of [1, 4, 19, 35, 50, 79, 80]) {
    g.deepest = at;
    for (let i = 0; i < 40; i++) {
      g.flags.bounties.jobs = [];
      const job = makeJob(g, i * 100 + at);
      assert.ok(job.gold > 0 && job.xp > 0 && job.n > 0, JSON.stringify(job));
      if (job.item) assert.ok(itemDef(job.item));
      if (job.type === 'depth') assert.ok(job.floor > at && job.floor <= TOTAL_LEVELS);
    }
  }
  delete g.flags.bounties;   // a save from before the board
  assert.equal(postJobs(g).jobs.length, BOARD_SIZE);
});

test('the caravan sells what someone can wear, a step ahead, and never twice', async () => {
  const g = await newGame(5);
  assert.deepEqual(caravanStock(g), []);
  for (const at of [2, 5, 12, 30, 45, 75]) {
    g.deepest = at;
    const crates = caravanStock(g);
    assert.ok(crates.length >= 4, `floor ${at}: ${crates.length} crates`);
    assert.equal(new Set(crates).size, crates.length);
    assert.ok(crates.every((k) => g.party.some((c) => canEquip(c, k))));
    assert.ok(crates.some((k) => itemDef(k).tier === caravanTier(at)));
    assert.deepEqual(caravanStock(g), crates, 'leaving and coming back changes nothing');
    caravanSold(g, crates[0]);
    assert.deepEqual(caravanStock(g), crates.slice(1));
  }
});

test('Hemlock offers to take only gear that improves nobody', async () => {
  const g = await newGame(5), hero = g.party[0];
  const worn = hero.equip.weapon, tier = itemDef(worn).tier;
  const fits = Object.keys(g.data.items.items).filter((k) => itemDef(k)?.slot === 'weapon' && canEquip(hero, k));
  const better = fits.find((k) => itemDef(k).tier > tier + 1);
  for (const c of g.party) c.pack.fill(null);
  for (const k of [worn, better, 'bandage']) assert.ok(addToPack(hero, k, 1));
  assert.deepEqual(spareGear(g).map((s) => s.key), [worn]);
  assert.match(describeItem(worn, g.party), new RegExp(hero.name));
});

test('map bits survive packing at every length', () => {
  for (const n of [1, 5, 6, 7, 625, 2401]) {
    const bits = Uint8Array.from({ length: n }, (_, i) => (i * 7919 % 13 < 5 ? 1 : 0));
    assert.deepEqual([...unpackBits(packBits(bits), n)], [...bits]);
  }
  assert.throws(() => unpackBits('AAAA', 6));
  assert.throws(() => unpackBits('!', 6));
});

test('a fully explored campaign fits browser storage and comes back whole', async () => {
  const g = await newGame(7);
  for (let L = 1; L <= TOTAL_LEVELS; L++) {
    g.enterLevel(L);
    g.level.seen.fill(1);
  }
  const m = g.level.monsters.find((x) => !x.guardian);
  Object.assign(m, { hp: 3, held: 1.23456, awake: true });
  const text = serialize(g);
  assert.ok(text.length < 500_000, `${text.length} characters`);
  assert.ok(/^[\u0000-\u00ff]*$/.test(text), 'one wide character doubles the cost of the whole save');
  const back = await newGame(1);
  deserialize(back, text);
  for (const [L, lv] of g.levels) {
    const other = back.levels.get(L);
    assert.deepEqual([...other.tiles], [...lv.tiles]);
    assert.deepEqual(other.monsters.map((x) => [x.key, x.name, x.x, x.y, x.hp, x.maxHp, x.atk, x.def, x.ward, x.guardian, x.guard, x.carries, x.desc]),
      lv.monsters.map((x) => [x.key, x.name, x.x, x.y, x.hp, x.maxHp, x.atk, x.def, x.ward, x.guardian, x.guard, x.carries, x.desc]));
    assert.deepEqual([...other.faces], [...lv.faces]);
    if (other.meta.guardianId) assert.ok(other.monsters.some((x) => x.id === other.meta.guardianId));
  }
  assert.equal(back.level.monsters.find((x) => x.key === m.key && x.hp === 3).held, 1.235);
});

test('a floor in the original save format still loads, and gains its lift', async () => {
  const g = await newGame(7);
  g.enterLevel(4);
  g.level.seen.fill(1);
  const save = JSON.parse(serialize(g)), lv = g.level;
  const faces = [...lv.faces].filter(([, f]) => f.kind !== 'lift');
  save.levels = [[4, { tiles: [...lv.tiles].join(''), seen: [...lv.seen].join(''), waypoint: null, cells: [...lv.cells], faces, dampening: [],
    monsters: lv.monsters.map(({ base, vx, vy, ...m }) => m), crystals: [] }]];
  for (const k of ['bounties', 'stats', 'difficulty']) delete save.flags[k];
  const back = await newGame(1);
  deserialize(back, JSON.parse(JSON.stringify(save)));
  assert.deepEqual([...back.level.tiles], [...lv.tiles]);
  assert.equal(back.level.monsters.length, lv.monsters.length);
  assert.ok(back.level.meta.lift);
  assert.equal(back.hardship.hurt, 1);
  run(back, 0.2);
  back.goTown();
  assert.equal(back.flags.bounties.jobs.length, BOARD_SIZE);
});

test('the dead leave the save, except the guardian whose absence opens the stairs', async () => {
  const g = await newGame(7);
  g.enterLevel(4);
  for (const m of g.level.monsters) { m.alive = false; m.hp = 0; }
  const back = await newGame(1);
  deserialize(back, serialize(g));
  assert.equal(back.level.monsters.length, 1);
  assert.ok(back.level.monsters[0].guardian && !back.level.monsters[0].alive);
});

test('a quiet minute is saved, a fight is not', async () => {
  const g = await newGame();
  g.enterLevel(1);
  g.level.monsters = [];
  let saves = 0;
  g.on('save', () => saves++);
  run(g, 61);
  assert.equal(saves, 1);
  const [x, y] = g.level.openNeighbors(g.mover.x, g.mover.y).find(([a, b]) => !g.level.cell(a, b)?.stairs);
  const m = makeMonster(g.data, 'goblin', x, y, 1, { guard: true });
  m.held = 1e9;
  g.level.monsters = [m];
  run(g, 70);
  assert.equal(saves, 1);
  m.alive = false;
  run(g, 0.2);
  assert.equal(saves, 2);
});

test('closing the window on a blackout or a victory keeps its outcome', async () => {
  for (const end of ['blackout', 'victory']) {
    const g = await newGame();
    g.enterLevel(1);
    g.gold = 1000;
    let saved;
    g.on('save', () => { saved = serialize(g); });
    g[end]();
    assert.equal(JSON.parse(saved).mode, 'town');
    const back = await newGame(1);
    deserialize(back, saved);
    assert.equal(back.mode, 'town');
    assert.equal(back.gold, end === 'blackout' ? 950 : 1000);
    assert.equal(!!back.flags.victory, end === 'victory');
  }
});

test('a second descent keeps the party, digs a new dungeon and is saved as such', async () => {
  const g = await newGame(7);
  g.enterLevel(4);
  const before = { names: g.party.map((c) => c.name), tiles: [...g.level.tiles].join('') };
  const foe = g.level.monsters.find((m) => m.guardian);
  g.goTown();
  assert.equal(g.descendAgain(99), false, 'not before the Heart is dead');
  g.enterLevel(TOTAL_LEVELS);
  g.gold = 500;
  g.damageMonster(g.level.monsters.find((m) => m.guardian), 1e6, null);
  assert.equal(g.mode, 'victory');
  g.goTown();
  g.gold = 500;
  assert.ok(g.descendAgain(7));
  assert.equal(g.gold, 500);
  assert.deepEqual(g.party.map((c) => c.name), before.names);
  assert.deepEqual(g.liftStops(), [1]);
  assert.equal(g.flags.bounties.jobs.length, BOARD_SIZE);
  g.enterLevel(4);
  const harder = g.level.monsters.find((m) => m.guardian);
  assert.equal(harder.key, foe.key);
  assert.ok(harder.maxHp > foe.maxHp * 1.5 && harder.atk > foe.atk);
  const wounded = g.level.monsters.find((m) => !m.guardian);
  wounded.hp -= 1;
  const back = await newGame(1);
  deserialize(back, serialize(g));
  assert.equal(back.cycle, 1);
  assert.deepEqual(back.level.monsters.map((m) => [m.key, m.hp, m.maxHp, m.atk, m.gold]), g.level.monsters.map((m) => [m.key, m.hp, m.maxHp, m.atk, m.gold]));
  assert.equal([...back.level.tiles].join(''), before.tiles);
});

test('the chronicle counts what happened', async () => {
  const g = await newGame();
  g.enterLevel(1);
  g.level.monsters = [];
  const free = [0, 1, 2, 3].find((d) => { const [x, y] = [g.mover.x + DX[d], g.mover.y + DY[d]]; return g.level.walkable(x, y); });
  g.mover.place(g.mover.x, g.mover.y, free);
  g.command({ move: FORWARD });
  run(g, 1);
  g.damageChar(g.party[0], 3, 'a test');
  const m = makeMonster(g.data, 'goblin', 1, 1, 1);
  g.level.monsters.push(m);
  g.damageMonster(m, 9999, null);
  const s = g.flags.stats;
  assert.equal(s.steps, 1);
  assert.equal(s.taken, 3);
  assert.equal(s.kills, 1);
  assert.equal(s.dealt, m.maxHp);
  assert.ok(Math.abs(s.time - 1) < 0.01);
  assert.ok(maxHp(g.party[0], g.data) > 3);
});
