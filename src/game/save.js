// Save / load. Levels are rebuilt from the seed and then patched with their
// saved state (tiles, cells, faces, monsters, automap). Browser storage holds
// about five megabytes for all three slots, so a floor keeps only what the
// party can still notice: bit-packed maps, and creatures as differences from
// a fresh one. Floors written before that (whole strings) still load.
import { buildLevel, computeLey, depthOf, TOTAL_LEVELS } from './levelgen.js';
import { makeMonster } from './monsters.js';
import { itemDef } from './items.js';
import { PACK_SLOTS, SLOTS } from './party.js';
import { validWaypoint } from './navigation.js';

export const SAVE_KEY = 'aethelgard-crawler-save-v1';
// Slot zero retains the original storage key. Exported files stay portable
// and never choose which local party they replace.
const SAVE_KEYS = [SAVE_KEY, SAVE_KEY + '-2', SAVE_KEY + '-3'];

export function savedParties() {
  return SAVE_KEYS.map((_, slot) => {
    const save = loadFromStorage(slot);
    if (!save) return { slot, empty: true };
    try {
      const { v, party, L, mode, gold, savedAt, deepest, flags } = JSON.parse(save);
      if (v === 1 && Array.isArray(party) && party.length === 4 && party.every(c => typeof c?.name === 'string')) {
        return { slot, party, floor: mode === 'town' ? 0 : L, gold, deepest, savedAt,
          time: flags?.stats?.time, difficulty: flags?.difficulty, won: !!flags?.victory };
      }
    } catch { /* An unreadable slot is occupied. Never silently reuse it. */ }
    return { slot, invalid: true };
  });
}

export function latestParty(slots) {
  return slots.filter(s => s.party).sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0))[0];
}

// Six map squares per character.
const SIX = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function packBits(bits) {
  let out = '';
  for (let i = 0; i < bits.length; i += 6) {
    let n = 0;
    for (let j = 0; j < 6; j++) if (bits[i + j]) n |= 1 << j;
    out += SIX[n];
  }
  return out;
}

export function unpackBits(text, length) {
  if (text.length !== Math.ceil(length / 6)) throw new Error('invalid floor size');
  const bits = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    const n = SIX.indexOf(text[Math.floor(i / 6)]);
    if (n < 0) throw new Error('invalid floor');
    bits[i] = (n >> (i % 6)) & 1;
  }
  return bits;
}

const TRANSIENT = new Set(['id', 'base', 'vx', 'vy', 'flash', 'recoil', 'attackAnim', 'dying', 'key', 'x', 'y']);
const kindOf = (m) => ({ guard: !!m.guard, boss: !!m.boss, guardian: !!m.guardian, ward: m.ward || 0 });
const tidy = (v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);

function packMonster(m, data, L) {
  const fresh = makeMonster(data, m.key, m.x, m.y, L, kindOf(m));
  const changed = {};
  for (const [k, v] of Object.entries(m)) {
    if (TRANSIENT.has(k) || v === undefined || JSON.stringify(v) === JSON.stringify(fresh[k])) continue;
    changed[k] = tidy(v);
  }
  return [m.key, m.x, m.y, { ...kindOf(m), ...changed }];
}

function unpackMonster([key, x, y, changed], data, L) {
  const m = { ...makeMonster(data, key, x, y, L, kindOf(changed)), ...changed };
  m.hp = Math.min(m.hp, m.maxHp);
  return m;
}

function packLevel(lv, data, L, cycle) {
  return {
    f: 2,
    tiles: packBits(lv.tiles),
    seen: packBits(lv.seen),
    waypoint: lv.waypoint || undefined,
    cells: [...lv.cells.entries()].filter(([, c]) => c.items.length || Object.keys(c).length > 1),
    faces: [...lv.faces.entries()],
    dampening: lv.dampening?.size ? [...lv.dampening].map(([i, n]) => [i, tidy(n)]) : undefined,
    // The dead have already dropped what they carried. Only a fallen guardian
    // still matters: its absence is what opens the stairs.
    monsters: lv.monsters.filter((m) => m.alive || m.guardian).map((m) => packMonster(m, data, depthOf(L, cycle))),
    crystals: (lv.meta.crystals || []).map((c) => [...lv.faces.entries()].find(([, f]) => f === c)?.[0]).filter(Boolean),
  };
}

function unpackLevel(L, s, data, seed, cycle) {
  const lv = buildLevel(L, data, seed, cycle);
  if (s.f === 2) {
    lv.tiles.set(unpackBits(s.tiles, lv.tiles.length));
    lv.seen.set(unpackBits(s.seen, lv.seen.length));
  } else {
    if (s.tiles.length !== lv.tiles.length || s.seen.length !== lv.seen.length) throw new Error('invalid floor size');
    for (let i = 0; i < lv.tiles.length; i++) { lv.tiles[i] = Number(s.tiles[i]); lv.seen[i] = Number(s.seen[i]); }
  }
  lv.cells = new Map(s.cells);
  lv.faces = new Map(s.faces);
  if (validWaypoint(lv, s.waypoint)) {
    const { x, y, dir } = s.waypoint;
    lv.waypoint = dir === undefined ? { x, y } : { x, y, dir };
  }
  lv.monsters = s.monsters.map((m) => (s.f === 2 ? unpackMonster(m, data, depthOf(L, cycle))
    : { ...m, base: data.monsters[m.key], dying: 0, windup: m.alive ? m.windup : null }));
  // IDs from buildLevel are process-local. Rebind the regenerated metadata
  // to the saved guardian, including in older saves of the final floor.
  const guardian = lv.monsters.find((m) => m.guardian);
  if (guardian) {
    lv.meta.guardianId = guardian.id;
    if (L === TOTAL_LEVELS) lv.meta.finalBossId = guardian.id;
  }
  lv.meta.crystals = s.crystals.map((k) => lv.faces.get(k)).filter(Boolean);
  lv.dampening = new Map(s.dampening || []);
  computeLey(lv, lv.meta.theme, L);
  return lv;
}

export function serialize(game) {
  const cond = (c) => Object.fromEntries(Object.entries(c.cond).map(([k, v]) => [k, v === Infinity ? -1 : v]));
  // A blackout and a victory both end in Oakhaven, so closing the window on
  // either screen resumes there with the outcome kept.
  const json = JSON.stringify({
    v: 1, seed: game.seed, gold: game.gold, L: game.L, mode: game.mode === 'dungeon' ? 'dungeon' : 'town',
    pos: [game.mover.x, game.mover.y, game.mover.dir], deepest: game.deepest, flags: game.flags,
    hand: game.hand,
    guardUntil: Math.max(0, game.guardUntil - game.time),
    guardReady: Math.max(0, game.guardReady - game.time),
    party: game.party.map((c) => ({ ...c, cond: cond(c), ready: Math.max(0, c.ready - game.time) })),
    levels: [...game.levels.entries()].map(([L, lv]) => [L, packLevel(lv, game.data, L, game.cycle)]),
    savedAt: new Date().toISOString(),
  });
  // One character outside Latin-1 doubles what a browser charges for the text.
  return json.replace(/[\u0100-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

export function deserialize(game, json, slot = game.saveSlot) {
  const s = typeof json === 'string' ? JSON.parse(json) : json;
  if (s.v !== 1) throw new Error('unknown save version');
  // Stage imports before replacing a running game.
  const validItem = (it) => !it || (itemDef(it.key) && Number.isInteger(it.n) && it.n > 0);
  if (s.party.length !== 4 || !validItem(s.hand) || !s.flags?.liftStops || !Number.isFinite(s.gold)
    || s.party.some((c) => !game.data.classes.hp_per_level[c.cls] || !c.stats || c.pack.length !== PACK_SLOTS
      || !c.pack.every(validItem) || SLOTS.some((k) => c.equip[k] && !itemDef(c.equip[k])))) throw new Error('invalid party');
  const party = s.party.map((c) => ({ ...c, cond: Object.fromEntries(Object.entries(c.cond).map(([k, v]) => [k, v === -1 ? Infinity : v])) }));
  const levels = new Map(s.levels.map(([L, p]) => [L, unpackLevel(L, p, game.data, s.seed, s.flags.cycle || 0)]));
  const town = s.mode === 'town' || !s.L;
  if (!town && (!Array.isArray(s.pos) || s.pos.length !== 3 || !s.pos.every(Number.isInteger)
    || !levels.get(s.L)?.inBounds(...s.pos) || levels.get(s.L).isSolid(...s.pos)
    || ![0, 1, 2, 3].includes(s.pos[2]))) throw new Error('invalid location');
  game.resetCampaign();
  game.saveSlot = slot;
  game.seed = s.seed;
  game.gold = s.gold;
  game.deepest = s.deepest;
  game.flags = s.flags;
  game.hand = s.hand;
  if (Number.isFinite(s.guardUntil)) game.guardUntil = s.guardUntil;
  if (Number.isFinite(s.guardReady)) game.guardReady = s.guardReady;
  game.party = party;
  game.levels = levels;
  game.L = s.L;
  if (town) { game.goTown('You return to Oakhaven.', false); return; }
  game.level = levels.get(s.L);
  game.ensureLift(game.level);
  game.mover.place(s.pos[0], s.pos[1], s.pos[2]);
  game.mode = 'dungeon';
  game.emit('mode', 'dungeon');
  game.emit('ambient', game.level.meta.theme);
  game.log(`${game.level.meta.name}. You pick up where you left off.`, 'title');
}

export function saveToStorage(game) {
  const key = SAVE_KEYS[game.saveSlot];
  if (game.demo || !key) return false;
  try { localStorage.setItem(key, serialize(game)); return true; } catch { return false; }
}

export function loadFromStorage(slot = 0) {
  try { return localStorage.getItem(SAVE_KEYS[slot]); } catch { return null; }
}
