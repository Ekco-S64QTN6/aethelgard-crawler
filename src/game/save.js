// Save / load. Levels are rebuilt from the seed and then patched with their
// saved state (tiles, cells, faces, monsters, automap), so saves stay small.
import { buildLevel, computeLey, TOTAL_LEVELS } from './levelgen.js';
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
      const { v, party, L, mode, gold, savedAt, deepest } = JSON.parse(save);
      if (v === 1 && Array.isArray(party) && party.length === 4 && party.every(c => typeof c?.name === 'string')) {
        return { slot, party, floor: mode === 'town' ? 0 : L, gold, deepest, savedAt };
      }
    } catch { /* An unreadable slot is occupied. Never silently reuse it. */ }
    return { slot, invalid: true };
  });
}

export function latestParty(slots) {
  return slots.filter(s => s.party).sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0))[0];
}

function packLevel(lv) {
  return {
    tiles: Array.from(lv.tiles).join(''),
    seen: Array.from(lv.seen).join(''),
    waypoint: lv.waypoint,
    cells: [...lv.cells.entries()],
    faces: [...lv.faces.entries()],
    dampening: Array.from(lv.dampening || []),
    monsters: lv.monsters.map(({ base, vx, vy, ...m }) => m),
    crystals: (lv.meta.crystals || []).map((c) => [...lv.faces.entries()].find(([, f]) => f === c)?.[0]).filter(Boolean),
  };
}

function unpackLevel(L, s, data, seed) {
  const lv = buildLevel(L, data, seed);
  if (s.tiles.length !== lv.tiles.length || s.seen.length !== lv.seen.length) throw new Error('invalid floor size');
  for (let i = 0; i < lv.tiles.length; i++) { lv.tiles[i] = Number(s.tiles[i]); lv.seen[i] = Number(s.seen[i]); }
  lv.cells = new Map(s.cells);
  lv.faces = new Map(s.faces);
  if (validWaypoint(lv, s.waypoint)) {
    const { x, y, dir } = s.waypoint;
    lv.waypoint = dir === undefined ? { x, y } : { x, y, dir };
  }
  lv.monsters = s.monsters.map((m) => ({ ...m, base: data.monsters[m.key] }));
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
  return JSON.stringify({
    v: 1, seed: game.seed, gold: game.gold, L: game.L, mode: game.mode === 'town' ? 'town' : 'dungeon',
    pos: [game.mover.x, game.mover.y, game.mover.dir], deepest: game.deepest, flags: game.flags,
    hand: game.hand,
    guardUntil: Math.max(0, game.guardUntil - game.time),
    guardReady: Math.max(0, game.guardReady - game.time),
    party: game.party.map((c) => ({ ...c, cond: cond(c), ready: Math.max(0, c.ready - game.time) })),
    levels: [...game.levels.entries()].map(([L, lv]) => [L, packLevel(lv)]),
    savedAt: new Date().toISOString(),
  });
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
  const levels = new Map(s.levels.map(([L, p]) => [L, unpackLevel(L, p, game.data, s.seed)]));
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
