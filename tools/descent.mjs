// Reproducible balance probe. Follow Listen with the default rolled party,
// fight at close range, use personal medicines and equip higher-tier loot.
// No rerolls, shopping, ranged kiting, spellcasting or free stat boosts.
import { newGame } from '../tests/helpers.mjs';
import { canEquip, itemDef, weaponReach } from '../src/game/items.js';
import { addToPack, attackStat, equipFromPack, maxHp, maxMp, raiseStat } from '../src/game/party.js';

const paths = ['Paladin', 'High Priest', 'Hunter', 'Wizard'];

function loot(g, x, y) {
  const tile = g.level.cell(x, y);
  if (!tile || g.level.barrierAt(x, y)) return;
  if (tile.chest && !tile.chest.opened) g.openChest(x, y);
  for (const it of [...tile.items]) {
    const d = itemDef(it.key);
    let c;
    if (d.slot === 'key' || it.key === 'phoenix_feather') c = g.party.find(p => p.pack.includes(null));
    else if (d.hp_restore) c = g.party.slice(0, 2).sort((a, b) => a.hp - b.hp)[0];
    else c = g.party.find((p, i) => canEquip(p, it.key)
      && !(d.slot === 'weapon' && i > 1 && weaponReach(it.key) === 'melee')
      && d.tier > (p.equip[d.slot] ? itemDef(p.equip[d.slot]).tier : 0));
    if (!c || !c.pack.includes(null)) continue;
    g.clickFloor(x, y, it);
    addToPack(c, it.key, it.n);
    g.hand = null;
    if (!canEquip(c, it.key)) continue;
    const i = c.pack.findIndex(p => p?.key === it.key);
    equipFromPack(c, i, g.data);
    if (c.pack[i]) {
      g.hand = c.pack[i];
      c.pack[i] = null;
      g.clickFloor(x, y);
    }
  }
}

async function run(seed) {
  const g = await newGame(seed), D = g.data;
  g.flags.difficulty = difficulty;
  let elapsed = 0, blocks = 0, rests = 0, fighting = 0, deaths = 0, blackouts = 0, hits = 0, swings = 0;
  g.on('sfx', s => { if (s === 'death') deaths++; });
  g.on('impact', (m, v) => { if (v === 'Blocked') blocks++; else { swings++; if (v !== 'Miss') hits++; } });
  g.enterLevel(1);
  let progress = 0, last = 0;
  function act() {
    const p = g.mover, lv = g.level;
    const turn = rel => g.command({ turn: rel === 3 ? -1 : 1 });
    for (const [i, c] of g.party.entries()) {
      if (c.advPending) g.advanceChar(c, paths[i]);
      if (c.statPending) raiseStat(c, attackStat(c, D), D);
      const idx = c.pack.findIndex(it => it && (it.key === 'phoenix_feather'
        ? g.party.some(a => !a.alive) : itemDef(it.key).hp_restore && c.alive && c.hp < maxHp(c, D) * 0.45));
      if (idx >= 0) g.useItem(c, idx);
    }
    const side = [0, 1, 3, 2].find(rel => lv.monsterAt(...p.target(rel)));
    if (side !== undefined) {
      fighting += 0.2;
      if (side) return turn(side);
      if (guard && g.monsterAhead(1).tAttack <= 0.45) g.guard();
      return g.action()?.run?.();
    }
    if (g.resting) return;
    loot(g, p.x, p.y);
    loot(g, ...p.target(0));
    if (g.party.some(c => c.alive && c.hp < maxHp(c, D) * 0.8) && !g.threatNear()) return g.toggleRest();
    const goal = g.nextObjective();
    if (!goal) throw new Error('Lost the trail on floor ' + g.L);
    const rel = (goal.dir - p.dir) & 3;
    if (rel) return turn(rel);
    const [x, y] = p.target(0), b = lv.barrierAt(x, y);
    if (b) { if (!b.target) g.clickBarrier(x, y); return; }
    if (!goal.steps && goal.kind === 'lever') return g.clickFace({ x, y, face: (p.dir + 2) & 3, u: 0.5, v: 0.5 });
    g.command({ move: 0 });
  }
  while (g.mode === 'dungeon') {
    if (g.deepest > progress) {
      progress = g.deepest;
      last = g.time;
      if (process.env.VERBOSE) console.log(seed, progress, g.party.map(c => c.level).join('/'), deaths, blackouts, Math.round(g.time));
    }
    if (g.time - last > 600) throw new Error('Stalled on floor ' + g.L + ' ' + JSON.stringify([g.mover, g.nextObjective()]));
    act();
    elapsed += 0.2;
    if (g.resting) rests += 0.2;
    for (let j = 0; j < 4; j++) g.update(0.05);
    if (g.mode === 'blackout') {
      if (++blackouts > 30) break;
      g.goTown();
      for (const c of g.party) { c.hp = maxHp(c, D); c.mp = maxMp(c); }
      g.enterLevel(Math.max(...g.liftStops()));
    }
    // A victorious party goes down again with what it is wearing.
    if (g.mode === 'victory' && g.cycle < cycles) {
      g.goTown();
      for (const c of g.party) { c.alive = true; c.hp = maxHp(c, D); c.mp = maxMp(c); }
      g.descendAgain(seed + g.cycle + 1);
      elapsed = blocks = rests = fighting = deaths = blackouts = hits = swings = progress = 0;
      last = g.time;
      g.enterLevel(1);
    }
  }
  return { seed, floor: g.deepest, result: g.mode, levels: g.party.map(c => c.level).join('/'), deaths, blackouts, blocks,
    hit: Math.round(100 * hits / swings) + '%', min: Math.round(elapsed / 60), fight: Math.round(fighting / 60), rest: Math.round(rests / 60) };
}

const guard = process.argv.includes('--guard');
const option = (name, fallback) => process.argv.find(arg => arg.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const difficulty = option('difficulty', 'adventurer');
const cycles = Number(option('cycle', 0));
const seeds = process.argv.slice(2).filter(arg => !arg.startsWith('--')).map(Number);
const results = [];
for (const seed of seeds.length ? seeds : [7]) {
  if (!Number.isSafeInteger(seed)) throw new Error('Pass integer seeds, and optionally --guard, --difficulty=ironclad or --cycle=1');
  results.push(await run(seed));
}
console.table(results);
if (results.some(r => r.result !== 'victory')) process.exitCode = 1;
