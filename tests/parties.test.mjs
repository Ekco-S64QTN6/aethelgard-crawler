import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from './helpers.mjs';
import { maxHp, maxMp } from '../src/game/party.js';
import { SAVE_KEY, serialize, deserialize, savedParties, latestParty, loadFromStorage, saveToStorage } from '../src/game/save.js';

function storage(t) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true,
    value: { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) } });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  return data;
}

test('original save remains in slot one and imported parties save only to the chosen slot', async t => {
  const data = storage(t);
  const g = await newGame(5);
  g.enterLevel(1);
  const original = JSON.stringify({ ...JSON.parse(serialize(g)), savedAt: '2020-06-07T10:00:00Z' });
  data.set(SAVE_KEY, original);
  assert.equal(latestParty(savedParties()).slot, 0);
  assert.deepEqual(savedParties().map(s => !!s.empty), [false, true, true]);
  const other = await newGame(35);
  other.on('mode', () => saveToStorage(other));
  deserialize(other, { ...JSON.parse(original), saveSlot: 0, mode: 'town' }, 2);
  assert.equal(other.saveSlot, 2);
  assert.equal(latestParty(savedParties()).slot, 2);
  assert.equal(JSON.parse(loadFromStorage(2)).mode, 'town');
  other.startNew(other.party, 1);
  assert.equal(JSON.parse(loadFromStorage(1)).L, 0);
  assert.equal(loadFromStorage(0), original);
  assert.throws(() => deserialize(other, { v: 2 }, 0));
  assert.equal(other.saveSlot, 1);
  other.demo = true;
  other.gold++;
  assert.equal(saveToStorage(other), false);
  assert.notEqual(JSON.parse(loadFromStorage(1)).gold, other.gold);
});

test('unreadable slots stay occupied and storage errors preserve the previous save', async t => {
  const data = storage(t);
  data.set(SAVE_KEY, 'damaged save');
  const slots = savedParties();
  assert.equal(slots[0].invalid, true);
  assert.equal(slots.find(s => s.empty).slot, 1);
  assert.equal(latestParty(slots), undefined);
  localStorage.setItem = () => { throw new Error('full'); };
  assert.equal(saveToStorage(await newGame()), false);
  assert.equal(loadFromStorage(), 'damaged save');
});

test('the field kit previews capped healing and spends from the right pack', async () => {
  const g = await newGame();
  const [owner, target] = g.party;
  assert.equal(g.supplies().get('bandage'), 4);
  assert.equal(g.useSupply('bandage', target), false);
  target.pack.fill(null);
  target.baseHp = 100;
  target.hp = 10;
  assert.equal(g.supplyEffect('bandage', target), '+13 HP');
  assert.ok(g.useSupply('bandage', target));
  assert.equal(target.hp, 23);
  assert.equal(owner.pack[0], null);
  assert.ok(target.pack.every(x => x === null));
  target.hp = maxHp(target, g.data) - 2;
  assert.equal(g.supplyEffect('healing_herb', target), '+2 HP');
  assert.ok(g.useSupply('healing_herb', target));
  assert.equal(target.hp, maxHp(target, g.data));
  assert.equal(g.useSupply('healing_herb', target), false);
});

test('a chosen hero can receive a cure, ether or a feather from another backpack', async () => {
  const g = await newGame();
  const [first, cleric, second, mage] = g.party;
  cleric.pack[5] = { key: 'antidote', n: 1 };
  assert.equal(g.useSupply('antidote', first), false);
  first.cond.poisoned = 5;
  assert.ok(g.useSupply('antidote', first));
  assert.ok(!first.cond.poisoned && !cleric.pack[5]);
  mage.mp = maxMp(mage) - 3;
  assert.equal(g.supplyEffect('ether', mage), '+3 MP');
  assert.ok(g.useSupply('ether', mage));
  assert.equal(mage.mp, maxMp(mage));
  cleric.pack[5] = { key: 'phoenix_feather', n: 1 };
  for (const c of [first, second]) { c.hp = 0; c.alive = false; }
  assert.equal(g.useSupply('phoenix_feather', mage), false);
  assert.ok(g.useSupply('phoenix_feather', second));
  assert.ok(second.alive && !first.alive);
  assert.equal(cleric.pack[5], null);
  assert.equal(g.useSupply('phoenix_feather', first), false);
});
