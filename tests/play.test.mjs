import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from './helpers.mjs';
import { CAMP_SPEED, GUARD_COOLDOWN, GUARD_WINDOW } from '../src/game/game.js';
import { makeMonster, canStrike } from '../src/game/monsters.js';
import { damageAfterWard } from '../src/game/combat.js';
import { BACK, FORWARD } from '../src/engine/movement.js';
import { compareGear, equipFromPack, exchangeItems, maxHp, packHas } from '../src/game/party.js';
import { weaponReach } from '../src/game/items.js';
import { SPELLS, spellRange, damageAmount, healAmount, amplification } from '../src/game/magic.js';
import { serialize, deserialize } from '../src/game/save.js';

async function corridor(distance = 1, guardian = false) {
  const g = await newGame();
  g.enterLevel(1);
  g.mover.place(4, 5, 1);
  for (let x = 3; x <= 7; x++) {
    g.level.setOpen(x, 5);
    g.level.cells.delete(x + ',5');
  }
  const m = makeMonster(g.data, 'goblin', 4 + distance, 5, 1, { guardian });
  m.atk = 30;
  m.hp = 500;
  m.tAttack = 0.4;
  g.level.monsters = [m];
  return { g, m };
}

function tick(g, frames) {
  for (let i = 0; i < frames; i++) g.update(0.05);
}

test('holding Strike cycles ready heroes and stops on a kill without looting or retargeting', async () => {
  const { g, m } = await corridor();
  m.tAttack = 10;
  const other = makeMonster(g.data, 'goblin', 6, 5, 1, { guard: true });
  g.level.monsters.push(other);
  const loot = g.level.ensureCell(m.x, m.y).items;
  loot.push({ key: 'bandage', n: 1 });
  g.holdStrike(g.action());
  tick(g, 20);
  assert.ok(g.party.every(c => c.ready > g.time));
  g.damageMonster(m, m.hp, null);
  tick(g, 60);
  assert.equal(g.striking, null);
  assert.equal(loot[0].key, 'bandage');
  assert.equal(other.hp, other.maxHp);
  assert.equal(g.hand, null);
});

test('a held ranged strike waits for a cooldown and cancels on movement', async () => {
  const { g, m } = await corridor(2);
  m.guard = true;
  g.party[2].ready = g.party[3].ready = 0.2;
  g.holdStrike(g.action());
  tick(g, 6);
  assert.equal(g.party[0].ready, 0);
  assert.ok(g.party[2].ready > 1);
  g.command({ turn: 1 });
  tick(g, 6);
  assert.equal(g.striking, null);
  assert.equal(g.party[3].ready, 0.2);
});

test('Guard blocks a single frontal attack, while a rear attack still lands', async () => {
  const { g, m } = await corridor();
  const behind = makeMonster(g.data, 'goblin', 3, 5, 1);
  behind.atk = 30;
  const hp = () => g.party.map(c => c.hp);
  const before = hp();
  g.guard();
  g.monsterAttacks(behind);
  assert.notDeepEqual(hp().slice(2), before.slice(2));
  assert.ok(g.guardUntil > 0);
  tick(g, 10);
  assert.deepEqual(hp().slice(0, 2), before.slice(0, 2));
  assert.equal(g.guardUntil, 0);
  g.guard();
  assert.equal(g.guardUntil, 0, 'still recovering');
  g.monsterAttacks(m);
  assert.notDeepEqual(hp().slice(0, 2), before.slice(0, 2));
});

test('Guard saves remaining durations, expires, and loads older saves without a guard', async () => {
  const { g, m } = await corridor();
  m.tAttack = 1;
  g.guard();
  tick(g, 4);
  const saved = JSON.parse(serialize(g));
  const fresh = await newGame();
  deserialize(fresh, saved);
  assert.equal(fresh.guardUntil, GUARD_WINDOW - 0.2);
  assert.equal(fresh.guardReady, GUARD_COOLDOWN - 0.2);
  tick(fresh, 18);
  assert.ok(fresh.party.some(c => c.hp < maxHp(c, g.data)));
  delete saved.guardUntil;
  delete saved.guardReady;
  deserialize(fresh, saved);
  assert.equal(fresh.guardReady, 0);
  assert.equal(fresh.guardUntil, 0);
});

test('only an alerted guardian can return fire, and cover interrupts the attack', async () => {
  const { g, m } = await corridor(3, true);
  const inRange = () => canStrike(g.level, m, g.mover);
  assert.equal(inRange(), false);
  g.attack(2);
  assert.equal(inRange(), true);
  assert.ok(m.tAttack >= 1.4);
  assert.equal(g.threatNear(), true);
  const blocker = makeMonster(g.data, 'goblin', 5, 5, 1);
  g.level.monsters.push(blocker);
  assert.equal(inRange(), false);
  blocker.alive = false;
  const door = g.level.ensureCell(6, 5).door = { open: 0, target: 0 };
  tick(g, 40);
  assert.equal(inRange(), false);
  assert.ok(g.party.every(c => c.hp === maxHp(c, g.data)));
  door.open = door.target = 1;
  assert.equal(inRange(), true);
  tick(g, 20);
  assert.ok(m.windup);
  tick(g, 12);
  assert.ok(g.party.some(c => c.hp < maxHp(c, g.data)));
  g.level.setWall(6, 5);
  assert.equal(inRange(), false);
});

test('camp speeds up the whole simulation and stops immediately for a threat', async () => {
  const { g, m } = await corridor(3);
  m.guard = true;
  g.party[0].hp = 1;
  g.party[0].cond.blessed = 5;
  g.toggleRest();
  g.update(0.05);
  assert.equal(g.time, CAMP_SPEED * 0.05);
  assert.ok(Math.abs(g.party[0].cond.blessed - (5 - g.time)) < 1e-6);
  m.x = 6;
  const before = g.time;
  g.update(0.05);
  assert.equal(g.time, before + 0.05);
  assert.equal(g.resting, false);
});

test('invalid spell targets spend no mana, cooldown or feedback roll', async () => {
  const { g, m } = await corridor();
  m.alive = false;
  for (const [slot, id] of [[1, 'thornax_mending'], [3, 'arcane_surge'], [3, 'sylvaras_storm'], [3, 'arcane_nova']]) {
    const c = g.party[slot];
    c.level = 15;
    if (slot === 3) c.adv = 'Wizard';
    c.mp = 50;
    const state = g.rng.s;
    g.cast(slot, id);
    assert.equal(c.ready, 0);
    assert.equal(c.mp, 50);
    assert.equal(g.rng.s, state);
  }
});

test('spell forecasts match actual rolls, including level, class and local amplification', async () => {
  const { g } = await corridor();
  for (const [slot, sp] of [[1, SPELLS.thornax_mending], [3, SPELLS.arcane_surge]]) {
    const c = g.party[slot], field = 0.8;
    const low = spellRange(c, sp, field, g.data);
    c.level = 15;
    const high = spellRange(c, sp, field, g.data);
    assert.ok(high[0] > low[1]);
    const roll = slot === 1 ? healAmount : damageAmount;
    const actual = [1, sp.dice[1]].map(r => roll(c, { dice: n => n * r }, sp.dice, amplification(field), g.data));
    assert.deepEqual(high, actual);
  }
});

test('equipping across full packs is a swap and preview leaves characters untouched', async () => {
  const g = await newGame();
  const [owner, , ranger, mage] = g.party;
  for (const c of g.party) c.pack.fill({ key: 'iron_plating', n: 1 });
  owner.pack[0] = { key: 'flame_scepter', n: 1 };
  const before = structuredClone(g.party);
  assert.ok(compareGear(mage, 'flame_scepter', g.data).some(d => d.name === 'Max hit' && d.delta > 0));
  assert.equal(compareGear(ranger, 'flame_scepter', g.data), null);
  assert.ok(equipFromPack(ranger, 0, g.data, owner));
  assert.deepEqual(g.party, before);
  assert.equal(equipFromPack(mage, 0, g.data, owner), null);
  assert.equal(mage.equip.weapon, 'flame_scepter');
  assert.equal(owner.pack[0].key, 'apprentice_wand');
  for (const key of ['whisperwood_recurve', 'aethervane', 'throwing_knife']) assert.equal(weaponReach(key), 'ranged');
});

test('full resources preserve supplies, and a feather still revives a fallen hero', async () => {
  const g = await newGame();
  const [c, cleric] = g.party;
  g.useItem(c, 0);
  g.useItem(cleric, 3);
  assert.ok(packHas(c, 'bandage'));
  assert.ok(packHas(cleric, 'ether'));
  cleric.pack[4] = { key: 'phoenix_feather', n: 1 };
  c.alive = false;
  c.hp = 0;
  g.useItem(cleric, 4);
  assert.ok(c.alive && c.hp > 0);
  assert.equal(cleric.pack[4], null);
});

test('full packs preserve ingredients, kits and unclaimed quest rewards', async () => {
  const g = await newGame(), c = g.party[0];
  for (const p of g.party) p.pack.fill({ key: 'iron_plating', n: 1 });
  c.pack[0] = { key: 'adventurers_pack', n: 1 };
  c.pack[1] = { key: 'honey_sap', n: 2 };
  c.pack[2] = { key: 'blood_thistle', n: 2 };
  const before = structuredClone(g.party);
  g.useItem(c, 0);
  assert.equal(exchangeItems(g.party, ['honey_sap', 'blood_thistle'], ['potion_standard']), false);
  const id = 'grimstone_relic';
  g.flags.quests[id] = { state: 'active', done: [...g.data.lore.quests[id].tasks] };
  assert.equal(g.completeQuest(id), false);
  assert.equal(g.gold, 30);
  assert.deepEqual(g.party, before);
  c.pack[3] = null;
  assert.equal(g.completeQuest(id), true);
  assert.ok(packHas(c, 'lightstone'));
  assert.equal(g.completeQuest(id), false);
  c.pack[2].n = 1;
  assert.ok(exchangeItems(g.party, ['honey_sap', 'blood_thistle'], ['potion_standard']));
  assert.ok(packHas(c, 'potion_standard'));
});

test('sidestepping a charged attack saves the party even inside guardian range', async () => {
  const { g, m } = await corridor(1, true);
  tick(g, 10);
  assert.equal(m.windup.x, 4);
  g.command({ move: BACK });
  assert.ok(canStrike(g.level, m, g.mover));
  g.guard();
  assert.equal(g.guardReady, 0, 'a missed attack does not cost a guard');
  const fresh = await newGame();
  deserialize(fresh, serialize(g));
  const foe = fresh.level.monsters[0];
  assert.deepEqual(foe.windup, m.windup);
  tick(fresh, 21);
  assert.equal(foe.windup, null);
  assert.ok(fresh.party.every(c => c.hp === maxHp(c, fresh.data)));
  assert.ok(foe.exposed > 1);
  foe.ward = 20;
  assert.equal(damageAfterWard(foe, 20), 20);
  tick(fresh, 31);
  assert.equal(damageAfterWard(foe, 20), 16);
});

test('returning too soon or just turning leaves a hero on the target square', async () => {
  const { g, m } = await corridor(1, true);
  m.family = 'dragon';
  tick(g, 4);
  g.command({ move: BACK });
  tick(g, 6);
  g.command({ move: FORWARD });
  tick(g, 6);
  g.command({ turn: 1 });
  tick(g, 15);
  assert.deepEqual(g.party.map(c => c.hp < maxHp(c, g.data)), [true, false, true, false]);
  assert.ok(!m.exposed);
});

test('Guard deflects an entire breath, leaving a window to counterattack', async () => {
  const { g, m } = await corridor(1, true);
  m.family = 'dragon';
  tick(g, 22);
  g.guard();
  tick(g, 10);
  assert.ok(g.party.every(c => c.hp === maxHp(c, g.data)));
  assert.equal(g.guardUntil, 0);
  assert.ok(m.exposed > 0);
  assert.equal(m.nextSpecial, 2);
});

test('venom ticks every two seconds across saves, stops at 1 HP and responds to antidotes', async () => {
  const { g, m } = await corridor(1, true);
  m.family = 'insect';
  for (const c of g.party) c.hp = 30;
  tick(g, 31);
  const i = g.party.findIndex(c => c.cond.poisoned > 0);
  assert.ok(i >= 0);
  m.alive = false;
  const hp = g.party[i].hp;
  tick(g, 25);
  const fresh = await newGame();
  deserialize(fresh, serialize(g));
  const c = fresh.party[i];
  assert.equal(c.hp, hp);
  tick(fresh, 15);
  assert.equal(c.hp, hp - 1);
  c.pack[6] = { key: 'antidote', n: 2 };
  fresh.useItem(c, 6);
  assert.ok(!c.cond.poisoned);
  fresh.useItem(c, 6);
  assert.equal(c.pack[6].n, 1, 'a healthy hero keeps the second antidote');
  tick(fresh, 90);
  assert.equal(c.hp, hp - 1);
  g.party[i].hp = 2;
  tick(g, 110);
  assert.equal(g.party[i].hp, 1);
  assert.ok(!g.party[i].cond.poisoned);
});

test('life drain heals only up to the health stolen and wither expires', async () => {
  const { g, m } = await corridor(1, true);
  m.family = 'undead';
  m.maxHp = 600;
  for (const c of g.party) c.hp = 2;
  tick(g, 31);
  assert.equal(m.hp, 501);
  m.family = 'horror';
  m.nextSpecial = 0;
  for (const c of g.party) c.hp = 30;
  tick(g, Math.ceil(m.tAttack / 0.05) + 2);
  assert.ok(g.party.some(c => c.cond.weakened > 4));
  m.alive = false;
  tick(g, 101);
  assert.ok(g.party.every(c => !c.cond.weakened));
});

test('Heartpulse hits the party and accelerates below half health', async () => {
  const { g, m } = await corridor(1, true);
  m.key = 'the_mountain_heart';
  m.maxHp = 1200;
  tick(g, 31);
  assert.ok(g.party.every(c => c.hp < maxHp(c, g.data)));
  assert.equal(m.nextSpecial, 1);
  tick(g, Math.ceil(m.tAttack / 0.05) + 2);
  assert.ok(m.windup);
  for (const c of g.party) c.hp = 1;
  tick(g, Math.ceil(m.tAttack / 0.05) + 2);
  assert.equal(g.mode, 'blackout');
  assert.ok(g.party.every(c => c.alive && c.hp === 1));
});
