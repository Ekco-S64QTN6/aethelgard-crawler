// Monster instances: Kaiacord bestiary entries scaled to dungeon depth, plus
// their real-time AI (wander, hunt by BFS, attack on a per-monster timer).
import { DX, DY } from '../engine/grid.js';
import { hashStr } from '../core/rng.js';

// Attack interval (seconds) by Kaiacord tier.
const ATTACK_CD = { trivial: 2.8, easy: 2.6, medium: 2.4, hard: 2.2, deadly: 2.0, boss: 1.8 };
const MOVE_CD = { trivial: 1.3, easy: 1.25, medium: 1.2, hard: 1.15, deadly: 1.1, boss: 1.0 };
// Archers and casters shoot along a clear corridor once they notice the party.
// They hold their ground to do it, so closing in or breaking the line works.
const SHOOTERS = new Set(('skeleton_archer thornwood_scout lich shadow_lich entombed_scholar dark_wizard azure_savant bog_hag '
  + 'medusa needle_sprite spire_seraph gaze_tyrant dead_gaze_tyrant gas_spore forge_fire_wisp shadow_wisp forge_fire_elemental').split(' '));
const BOLT_POWER = 0.6;   // a shot from range against the same creature's blow
export const STRIKE_RANGE = 3;
let nextId = 1;

// depth = overall level index (1..80). Kaiacord's Spine runs everything at
// difficulty 5 (1.6x) for level-15 characters; here the multiplier ramps from
// 0.5 at the surface to 1.6 at the Mountain Heart, with Kaiacord's floor caps.
export function scaleFor(depth) {
  return 0.5 + (1.1 * (Math.max(1, depth) - 1)) / 79;
}

export function makeMonster(data, key, x, y, depth, opts = {}) {
  const base = data.monsters[key];
  if (!base) throw new Error(`unknown monster ${key}`);
  const m = scaleFor(depth);
  const spineFloor = Math.max(1, depth - 3);
  const hpCap = 80 + spineFloor * 3;
  const atkCap = Math.min(12 + Math.floor(spineFloor / 5), 24);
  let hp = Math.max(4, Math.round(base.hp * m));
  // Attack ramps a little slower on the first floors, where a fresh party
  // fights in real time instead of Kaiacord's one exchange per command.
  let atk = Math.round(base.attack * Math.min(m, 0.35 + depth * 0.03));
  if (!opts.guardian) { hp = Math.min(hp, hpCap); atk = Math.min(atk, atkCap); }
  let def = base.defense;
  if (opts.guardian) {
    // spine_dungeon.scale_stair_guardian, eased for the full descent.
    hp = Math.max(hp + 1, Math.ceil(hpCap * 1.2 * Math.min(1, 0.35 + depth / 60)));
    atk = Math.max(atk + 2, Math.min(atkCap + 2, Math.round(atk * 1.2) + 2));
    // Kaiacord's stair guardians run DEF 20-29 against level-15 heroes; with a
    // whole descent to level through, they stay about 11 above the party's
    // expected attack bonus instead (roughly half of swings land).
    def = Math.max(def, Math.min(22, 12 + Math.floor(depth / 8)));
  }
  const h = hashStr(key);
  const hue = (h % 360) / 360;
  return {
    id: nextId++, key, name: (opts.name || base.name).trim(), base, desc: base.desc,
    tier: base.tier, family: base.family,
    hp, maxHp: hp, atk, def,
    dmgScale: Math.min(1, 0.45 + depth * 0.035), // tier damage dice reach full strength ~16 levels down
    xp: Math.round(base.xp * (0.7 + depth / 30)),
    gold: Math.round((base.gold || 0) * (0.8 + depth / 40)),
    x, y, dir: 2, alive: true,
    guard: !!opts.guard, boss: !!opts.boss, guardian: !!opts.guardian,
    shooter: SHOOTERS.has(key),
    ward: opts.ward || 0,             // Resonance Ward: % of incoming damage absorbed
    atkCd: ATTACK_CD[base.tier] || 2.4, moveCd: MOVE_CD[base.tier] || 1.2,
    tAttack: 1.0 + (h % 100) / 100, tMove: (h % 70) / 100,
    held: 0, flash: 0, attackAnim: 0, awake: false,
    carries: opts.carries ? [...opts.carries] : [],
    variant: h,
    tint: [0.88 + 0.24 * Math.abs(Math.sin(hue * 6.28)), 0.88 + 0.24 * Math.abs(Math.sin(hue * 6.28 + 2)), 0.88 + 0.24 * Math.abs(Math.sin(hue * 6.28 + 4))],
  };
}

// Kaiacord rare_spawns: 1 spawn in 40 is a variant (Gilded, Elder, Resonant,
// or Pale between 18:00 and 06:00 local time). Whispering ones stay in the
// Whisperwood. Guardians and bosses are never variants.
export function maybeVariant(mon, data, rng, hour = new Date().getHours()) {
  if (mon.guardian || mon.boss || rng.int(data.dungeon.rare_one_in || 40) !== 0) return mon;
  const night = hour >= 18 || hour < 6;
  const pool = Object.entries(data.dungeon.rare_variants)
    .filter(([id, v]) => !(v.night_only && !night) && !(v.locations && !v.locations.includes('aeridor_ruins')))
    .map(([id]) => id);
  if (!pool.length) return mon;
  const id = rng.pick(pool);
  const v = data.dungeon.rare_variants[id];
  mon.rare = id;
  mon.name = `${v.prefix} ${mon.name}`;
  mon.hp = mon.maxHp = Math.round(mon.hp * v.hp);
  mon.xp = Math.round(mon.xp * v.xp);
  mon.gold = Math.round(mon.gold * v.gold);
  mon.rareDrop = v.drop;
  mon.desc = `${v.desc} ${mon.desc}`;
  mon.tint = id === 'gilded' ? [1.4, 1.15, 0.5] : id === 'pale' ? [1.2, 1.2, 1.25] : id === 'resonant' ? [0.7, 1.2, 1.4] : [0.9, 1.1, 0.8];
  return mon;
}

export function isUndead(mon, undeadNames) {
  if (mon.family === 'undead') return true;
  const n = mon.name.toLowerCase();
  return undeadNames.some((u) => n.includes(u));
}

// Natural creatures (for Tree Memory): not undead, not constructs.
export function isNatural(mon) {
  return !['undead', 'construct', 'elemental', 'demon', 'horror'].includes(mon.family);
}

// Awakened stair guardians and shooters attack along clear corridors.
// Use the same line of sight for the warning, resting and the actual hit.
export function canStrike(level, m, party) {
  const dx = party.x - m.x, dy = party.y - m.y;
  const distance = Math.abs(dx) + Math.abs(dy);
  if (distance === 1) return true;
  if (!(m.guardian || m.shooter) || !m.awake || (dx && dy) || distance < 2 || distance > STRIKE_RANGE) return false;
  for (let i = 1; i < distance; i++) {
    const x = m.x + i * Math.sign(dx), y = m.y + i * Math.sign(dy);
    if (!level.passable(x, y) || level.cell(x, y)?.stairs) return false;
  }
  return true;
}

export function strikePower(m, party) {
  const distance = Math.abs(party.x - m.x) + Math.abs(party.y - m.y);
  return m.shooter && !m.guardian && distance > 1 ? BOLT_POWER : 1;
}

// Special attacks commit to one square. The wind-up keeps counting down
// after a dodge, so returning to that square too soon is still dangerous.
const VENOM = { name: 'Venom', color: '#a9ef50', condition: 'poisoned', duration: 6,
  detail: 'Poisons one hero for six seconds. An antidote stops the damage.' };
const DRAIN = { name: 'Life drain', color: '#df79ff', drain: true,
  detail: 'Recovers a third of the health it steals from one hero.' };
const WITHER = { name: 'Wither', color: '#a688ff', condition: 'weakened', duration: 5,
  detail: 'Halves one hero’s attack bonus for five seconds.' };
const BREATH = { name: 'Breath', color: '#62eaff', targets: 'rank', power: 0.6,
  detail: 'Sweeps across both heroes on the side facing the creature.' };
const CRUSH = { name: 'Crush', color: '#ff9142', power: 1.25,
  detail: 'Strikes one hero for 25% more damage.' };
const PULSE = { name: 'Heartpulse', color: '#ff3767', targets: 'party', power: 0.33,
  detail: 'Strikes all four heroes. Below half health the Heart pulses every other attack.' };

export function specialAttack(m) {
  if (m.key === 'the_mountain_heart') return PULSE;
  if (m.family === 'insect' || m.family === 'plant' || /snake|viper|serpent/.test(m.key)) return VENOM;
  if (m.family === 'undead' || m.family === 'ooze') return DRAIN;
  if (m.family === 'horror' || m.family === 'demon') return WITHER;
  if (m.family === 'dragon' || m.family === 'elemental') return BREATH;
  return CRUSH;
}

export function onTarget(m, p) {
  return !m.windup || (p.x === m.windup.x && p.y === m.windup.y);
}

// One AI tick for every monster. `game` supplies party position, level, and
// the attack callback. Movement uses the same collision check as the party.
export function updateMonsters(game, dt) {
  const L = game.level;
  const P = game.mover;
  let dist = null; // lazily computed BFS from the party
  for (const m of L.monsters) {
    if (m.dying > 0) m.dying = Math.max(0, m.dying - dt);
    if (!m.alive) continue;
    m.flash = Math.max(0, m.flash - dt * 4);
    m.recoil = Math.max(0, (m.recoil || 0) - dt * 5);
    m.attackAnim = Math.max(0, m.attackAnim - dt);
    if (m.exposed > 0) m.exposed = Math.max(0, m.exposed - dt);
    if (m.held > 0) { m.held -= dt; continue; }
    m.tMove -= dt;
    const adx = P.x - m.x, ady = P.y - m.y;
    const inRange = canStrike(L, m, P);
    if (inRange || m.windup) {
      // Guardians open with a special. Other enemies lead with a quick swing.
      m.nextSpecial ??= m.guardian || m.boss ? 0 : 1;
      if (!m.windup && m.nextSpecial === 0) {
        m.tAttack = Math.max(1.5, m.tAttack);
        m.windup = { x: P.x, y: P.y, duration: m.tAttack };
      }
      m.tAttack -= dt;
      m.awake = true;
      if (onTarget(m, P)) m.dir = adx > 0 ? 1 : adx < 0 ? 3 : ady > 0 ? 2 : 0;
      if (m.tAttack <= 0) {
        m.tAttack = m.atkCd + (m.windup ? 0.6 : 0);
        m.attackAnim = 0.35;
        game.monsterAttacks(m, inRange);
        const enraged = m.key === 'the_mountain_heart' && m.hp <= m.maxHp / 2;
        m.nextSpecial = m.windup ? (enraged ? 1 : 2) : m.nextSpecial - 1;
        m.windup = null;
        if (game.mode !== 'dungeon') return;
      }
      continue;
    }
    // Give the player a visible wind-up instead of a hit on first contact.
    m.tAttack = Math.max(0.7, m.tAttack - dt);
    if (m.guard || m.guardian) continue; // guards hold their room
    if (m.tMove > 0) continue;
    m.tMove = m.moveCd;
    if (!dist) dist = L.bfs(P.x, P.y, (x, y) => {
      const c = L.cell(x, y);
      return !L.isSolid(x, y) && !L.barrierAt(x, y) && !c?.stairs && !c?.pit;
    });
    const here = dist[L.idx(m.x, m.y)];
    if (here < 0) { m.awake = false; continue; }
    if (here <= 6) m.awake = true;
    if (!m.awake || here > 9) {
      if (game.rng.next() < 0.25) wander(game, m);
      continue;
    }
    // Step to the neighbour with the smallest distance to the party.
    let best = null, bestD = here;
    for (let d = 0; d < 4; d++) {
      const nx = m.x + DX[d], ny = m.y + DY[d];
      if (!L.inBounds(nx, ny)) continue;
      const nd = dist[L.idx(nx, ny)];
      if (nd < 0 || nd >= bestD) continue;
      if (nx === P.x && ny === P.y) continue;
      if (!L.walkable(nx, ny)) continue;
      best = [nx, ny, d]; bestD = nd;
    }
    if (best) { m.x = best[0]; m.y = best[1]; m.dir = best[2]; game.onMonsterMoved(m); }
  }
}

function wander(game, m) {
  const L = game.level;
  const d = game.rng.int(4);
  const nx = m.x + DX[d], ny = m.y + DY[d];
  if (L.walkable(nx, ny) && !(nx === game.mover.x && ny === game.mover.y)) {
    m.x = nx; m.y = ny; m.dir = d;
    game.onMonsterMoved(m);
  }
}
