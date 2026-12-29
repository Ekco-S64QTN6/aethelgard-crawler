// What the caravan brings to Oakhaven: a few crates of gear from the Deep, a
// step ahead of ordinary drops. The crates change with every new deepest
// floor and never by leaving and coming back.
import { Rng, hashStr } from '../core/rng.js';
import { itemDef, canEquip } from './items.js';
import { SLOTS } from './party.js';
import { depthOf } from './levelgen.js';

export const CRATES = 6;
const MARKUP = 1.25;

// Best tier on offer once the party has seen floor `at`.
export function caravanTier(at) {
  return [[71, 7], [37, 6], [22, 5], [12, 4], [5, 3]].find(([from]) => at >= from)?.[1] || 2;
}

export function caravanPrice(key) { return Math.round(itemDef(key).value * MARKUP); }

export function caravanStock(game) {
  const at = game.deepest;
  if (at < 2) return [];
  const rng = new Rng(hashStr(`caravan:${game.seed}:${at}`));
  const top = caravanTier(depthOf(at, game.cycle)), out = [];
  const gear = Object.entries(game.data.items.items).filter(([key, d]) => SLOTS.includes(d.slot) && !d.deprecated && d.value > 0
    && d.tier <= top && d.tier >= top - 1 && game.party.some((c) => canEquip(c, key)));
  for (let i = 0; i < CRATES; i++) {
    // Two crates of the best tier, always one of them a weapon.
    const pool = gear.filter(([key, d]) => !out.includes(key) && (i < 2 ? d.tier === top : true) && (i ? true : d.slot === 'weapon'));
    if (!pool.length) continue;
    out.push(rng.pick(pool)[0]);
  }
  const sold = game.flags.caravan?.at === at ? game.flags.caravan.sold : [];
  return out.filter((key) => !sold.includes(key));
}

export function caravanSold(game, key) {
  if (game.flags.caravan?.at !== game.deepest) game.flags.caravan = { at: game.deepest, sold: [] };
  game.flags.caravan.sold.push(key);
}

// Gear in the packs that is no step up for anyone: what Hemlock may take in one go.
export function spareGear(game) {
  const out = [];
  for (const c of game.party) c.pack.forEach((it) => {
    const d = it && itemDef(it.key);
    if (!d?.value || !SLOTS.includes(d.slot)) return;
    const wanted = game.party.some((p) => canEquip(p, it.key) && (p.equip[d.slot] ? itemDef(p.equip[d.slot]).tier : 0) < d.tier);
    if (!wanted) out.push({ c, key: it.key, n: it.n });
  });
  return out;
}
