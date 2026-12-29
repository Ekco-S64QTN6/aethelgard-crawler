// Game state and rules: the glue between the engine (grid, movement,
// renderer) and Aethelgard's content (party, combat, magic, levels, town).
import { DX, DY, ckey, DIR_NAMES, opposite } from '../engine/grid.js';
import { Mover, FORWARD } from '../engine/movement.js';
import { Rng, rng as globalRng } from '../core/rng.js';
import { buildLevel, levelInfo, TOTAL_LEVELS, RUINS_FLOORS, rollLoot, lootTier, computeLey, depthOf, harden } from './levelgen.js';
import { makeMonster, updateMonsters, canStrike, onTarget, specialAttack, strikePower } from './monsters.js';
import { countDeed, describeJob, postJobs } from './bounties.js';
import { knownRoute } from './navigation.js';
import { itemDef, itemKind } from './items.js';
import {
  maxHp, maxMp, gainXp, addToPack, removeFromPack, packHas, attackCooldown, reach, klass, title, advance, exchangeItems,
} from './party.js';
import { resolvePlayerHit, resolveMonsterHit, targetSlots, damageAfterWard, undeadCheck } from './combat.js';
import {
  SPELLS, knownSpells, feedbackRisk, mitigation, amplification, rollFeedback, healAmount, healingMultiplier, damageAmount, mpRegenPerSec, bleedLabel,
} from './magic.js';

// "the goblin", but "The Mountain Heart" already carries its article.
const the = (m) => (/^The /.test(m.name) ? m.name : `the ${m.name}`);
const The = (m) => { const s = the(m); return s[0].toUpperCase() + s.slice(1); };

const DOOR_SPEED = 1.8;     // panel travel per second
const REACH_FACE = 1.05;    // click distance for wall objects (the adjacent wall)
const REACH_DOOR = 1.6;     // a door one block ahead
export const GUARD_WINDOW = 0.65;
export const GUARD_COOLDOWN = 4;
export const CAMP_SPEED = 4;
export const DEATH_TIME = 0.75;   // how long a slain creature takes to crumble
export const LID_TIME = 0.45;     // an opened chest shows its lid, then crumbles too
const AUTOSAVE = 60;              // seconds of play between saves on one floor
const LIFT_EVERY = 5;             // the Resonance Lift stops at Deep 1, 5, 10, ...

// Chosen with the party and changeable at any time: only how hard blows land
// and what they teach. Layouts, loot and creatures are the same for everyone.
export const DIFFICULTIES = {
  wanderer: { name: 'Wanderer', hurt: 0.65, xp: 1, desc: 'Foes and traps hit a third softer. For the story and the map.' },
  adventurer: { name: 'Adventurer', hurt: 1, xp: 1, desc: 'The intended descent.' },
  ironclad: { name: 'Ironclad', hurt: 1.4, xp: 1.2, desc: 'Foes and traps hit 40% harder. Heroes learn 20% faster.' },
};

export class Game {
  constructor(data, { seed = (Date.now() & 0x7fffffff), rng = globalRng } = {}) {
    this.data = data;
    this.seed = seed;
    this.rng = rng;
    this.listeners = {};
    this.saveSlot = 0;
    this.resetCampaign();
  }

  resetCampaign() {
    this.stopStrike();
    this.party = [];
    this.gold = 0;
    this.mode = 'title';      // title | create | dungeon | town | blackout | victory
    this.L = 0;
    this.level = null;
    this.levels = new Map();  // L -> Level (kept for the session; saved by save.js)
    this.mover = new Mover(0, 0, 0);
    this.time = 0;
    this.guardUntil = 0;
    this.guardReady = 0;
    this.hand = null;         // item held on the cursor: { key, n }
    this.flags = { flame: false, altar: false, symbolGiven: false, liftStops: [], kills: {}, seenMonsters: {}, pagesFound: [], setsDone: [], quests: {}, fountainUsed: false,
      difficulty: 'adventurer', stats: {} };
    this.deepest = 0;
    this.resting = false;
    this.viewTint = null;     // { rgb:[r,g,b], t }
    this.shake = 0;
    this.lastRoom = null;
    this.travelling = false;  // walking to the pinned waypoint
    this.saveIn = AUTOSAVE;
    this.input = [];          // buffered movement commands
    this.emit('reset');
  }

  // ── Events (UI, audio) ────────────────────────────────────────────────────
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, ...a) { for (const fn of this.listeners[ev] || []) fn(...a); }
  log(msg, cls = '') { this.emit('log', msg, cls); }
  // `at` is the square a sound comes from; without one it belongs to the party.
  sfx(name, at = null, opts = null) { this.emit('sfx', name, at, opts); }

  get cycle() { return this.flags.cycle || 0; }

  get hardship() { return DIFFICULTIES[this.flags.difficulty] || DIFFICULTIES.adventurer; }

  // The chronicle, and the jobs on Oakhaven's notice board. Saves from before
  // either existed start counting now.
  count(what, n = 1) {
    const s = this.flags.stats ||= {};
    s[what] = (s[what] || 0) + n;
  }

  deed(type, detail) {
    for (const job of countDeed(this, type, detail)) {
      this.log(`Notice board: “${describeJob(job).text}” Done. Collect your pay in Oakhaven.`, 'good');
      this.sfx('coin');
    }
  }

  claimJob(serial) {
    const board = this.flags.bounties;
    const job = board?.jobs.find((j) => j.serial === serial);
    if (this.mode !== 'town' || !job || job.have < job.n) return false;
    if (job.item && !this.stow({ key: job.item, n: 1 })) {
      this.log('Free a pack slot to take the whole reward.', 'bad');
      return false;
    }
    board.jobs.splice(board.jobs.indexOf(job), 1);
    board.paid++;
    this.gold += job.gold;
    for (const c of this.party) for (const m of gainXp(c, job.xp, this.data)) this.log(m, 'good');
    this.log(`${describeJob(job).from} pays ${job.gold} gold. (+${job.xp} XP each)`, 'good');
    this.sfx('coin');
    postJobs(this);
    return true;
  }

  // ── Setup ─────────────────────────────────────────────────────────────────
  startNew(party, slot = 0, difficulty = 'adventurer') {
    this.resetCampaign();
    this.saveSlot = slot;
    this.flags.difficulty = difficulty;
    this.party = party;
    this.gold = 30;
    this.goTown('You arrive in Oakhaven, where the Trade Road meets the Whisperwood edge. Grey, damp, watchful. The smell of woodsmoke and wet earth.');
  }

  goTown(msg, returning = true) {
    this.stopStrike();
    this.guardUntil = 0;
    this.input.length = 0;
    this.resting = false;
    this.mode = 'town';
    this.level = null;
    this.travelling = false;
    if (returning) this.flags.fountainUsed = false;
    postJobs(this);
    this.emit('ambient', null);
    if (msg) this.log(msg, 'lore');
    this.emit('mode', 'town');
  }

  // arrive: 'up' = came down the stairs (start at the up stairs), 'down' =
  // climbed up, 'lift' = stepped off the Resonance Lift, 'fall' = through a pit.
  enterLevel(L, arrive = 'up') {
    this.stopStrike();
    this.travelling = false;
    this.saveIn = AUTOSAVE;
    this.guardUntil = 0;
    this.input.length = 0;
    this.L = L;
    if (!this.levels.has(L)) this.levels.set(L, buildLevel(L, this.data, this.seed, this.cycle));
    this.level = this.levels.get(L);
    const lv = this.level;
    const m = lv.meta;
    this.ensureLift(lv);
    if (arrive === 'lift' && m.lift) {
      this.mover.place(m.lift.x, m.lift.y, opposite(m.lift.dir));
    } else if (arrive === 'fall') {
      this.mover.place(...this.landing(lv));
    } else if (arrive === 'down' && m.down) {
      const [sx, sy] = m.down;
      const [fx, fy, d] = lv.openNeighbors(sx, sy)[0];
      this.mover.place(fx, fy, d);
    } else {
      this.mover.place(m.start.x, m.start.y, m.start.dir);
    }
    this.mode = 'dungeon';
    this.resting = false;
    const fresh = L > this.deepest;
    this.deepest = Math.max(this.deepest, L);
    if (m.lift && !this.flags.liftStops.includes(L)) {
      this.flags.liftStops.push(L);
      this.log(`The Resonance Lift will now stop here (Ironvein Deep ${m.floor}). Its door is close to the stairs.`, 'good');
    }
    this.lastRoom = null;
    this.lid = null;
    this.floorMapDirty = true;
    this.log(`${m.name}`, 'title');
    this.log(m.flavor, 'lore');
    this.emit('mode', 'dungeon');
    this.emit('ambient', m.theme);
    const [place, title] = m.name.split(': ');
    this.emit('banner', title || place, title ? place : '', fresh ? m.flavor : '');
    this.markSeen();
    if (fresh) this.deed('depth', L);
    this.emit('save');
  }

  // ── The Resonance Lift ────────────────────────────────────────────────────
  liftStops() {
    return [1, ...this.flags.liftStops.filter((l) => l > RUINS_FLOORS)];
  }

  // The lift opens on a wall beside the arrival stairs. Placing it on entry
  // rather than in the generator also gives one to floors in older saves.
  ensureLift(lv) {
    const { kind, floor, start } = lv.meta;
    if (kind !== 'spine' || (floor !== 1 && floor % LIFT_EVERY)) return;
    const at = (x, y, d) => ({ x, y, dir: d });
    for (const [key, f] of lv.faces) {
      if (f.kind !== 'lift') continue;
      const [wx, wy, side] = key.split(',').map(Number);
      lv.meta.lift = at(wx + DX[side], wy + DY[side], opposite(side));
      return;
    }
    const plain = (x, y) => { const c = lv.cell(x, y); return !lv.isSolid(x, y) && !c?.stairs && !c?.door && !c?.gate && !c?.pit; };
    const dist = lv.bfs(start.x, start.y, plain);
    let best = null;
    for (let y = 1; y < lv.h - 1; y++) for (let x = 1; x < lv.w - 1; x++) {
      const r = dist[lv.idx(x, y)];
      if (r < 0 || (best && r >= best.r)) continue;
      // Beside the party first, then straight ahead: never behind, at the stairs.
      for (const turn of [1, 3, 0]) {
        const d = (start.dir + turn) & 3, wx = x + DX[d], wy = y + DY[d];
        if (!lv.isSolid(wx, wy) || lv.face(wx, wy, opposite(d)) || lv.cell(wx, wy)?.secret) continue;
        best = { ...at(x, y, d), r, wx, wy };
        break;
      }
    }
    if (!best) return;
    lv.setFace(best.wx, best.wy, opposite(best.dir), { kind: 'lift', tex: 'lift' });
    lv.meta.lift = at(best.x, best.y, best.dir);
  }

  // Where the lift can go from here: Oakhaven (0) and every other known stop.
  liftRoutes() {
    return [0, ...this.liftStops().filter((l) => l > RUINS_FLOORS && l !== this.L)];
  }

  rideLift(L) {
    const lift = this.level?.meta.lift;
    if (this.mode !== 'dungeon' || !lift || this.mover.x !== lift.x || this.mover.y !== lift.y || !this.liftRoutes().includes(L)) return false;
    if (this.threatNear()) { this.log('The lift will not close its doors with enemies this near.', 'bad'); return false; }
    this.sfx('lift');
    if (L) this.enterLevel(L, 'lift');
    else this.goTown('The Resonance Lift hums a rising fifth. Grey daylight, wet grass, and the road back to Oakhaven.');
    return true;
  }

  // ── Pits ──────────────────────────────────────────────────────────────────
  // A fall skips the stair guardian at the price of a bruised party and an
  // unknown landing. It always leaves everyone alive, on this side of the locks.
  fall() {
    this.sfx('fall');
    this.log('The floor is gone. You drop into the dark.', 'bad');
    this.count('pits');
    this.enterLevel(this.L + 1, 'fall');
    this.shake = 1;
    this.sfx('quake');
    for (const c of this.party) {
      if (!c.alive) continue;
      const loss = Math.min(Math.ceil(c.hp) - 1, Math.ceil(maxHp(c, this.data) * 0.12 * this.hardship.hurt));
      if (loss <= 0) continue;
      c.hp -= loss;
      c.flash = 1;
    }
    this.log('You land hard among old stone. Bruised, and one floor deeper.', 'bad');
  }

  landing(lv) {
    const { start } = lv.meta;
    const free = (x, y) => { const c = lv.cell(x, y); return !lv.isSolid(x, y) && !c?.stairs && !c?.pit && !c?.gate && !c?.door?.locked; };
    const dist = lv.bfs(start.x, start.y, free);
    const spots = [];
    for (let y = 1; y < lv.h - 1; y++) for (let x = 1; x < lv.w - 1; x++) {
      const c = lv.cell(x, y);
      if (dist[lv.idx(x, y)] < 3 || c?.door || c?.plate || c?.chest) continue;
      if (lv.monsters.some((m) => m.alive && Math.abs(m.x - x) + Math.abs(m.y - y) < 5)) continue;
      spots.push([x, y]);
    }
    if (!spots.length) return [start.x, start.y, start.dir];
    const [x, y] = this.rng.pick(spots);
    return [x, y, lv.openNeighbors(x, y)[0][2]];
  }

  // ── Per-frame update ──────────────────────────────────────────────────────
  update(dt) {
    if (this.mode !== 'dungeon') return;
    // Pass time at camp without skipping a pursuer's movement or the
    // instant that it interrupts rest. Timed buffs expire at the same rate.
    this.tick(dt);
    for (let i = 1; i < CAMP_SPEED && this.resting && this.mode === 'dungeon'; i++) this.tick(dt);
  }

  tick(dt) {
    this.time += dt;
    this.count('time', dt);
    const finished = this.mover.update(dt);
    if (finished) this.markSeen();
    if (!this.mover.busy && this.level.cell(this.mover.x, this.mover.y)?.pit) this.fall();
    if (!this.mover.busy && this.input.length) this.runCommand(this.input.shift());
    else if (this.travelling && !this.mover.busy) this.travelStep();
    // A buffered step can leave the dungeon or trigger a fatal trap.
    if (this.mode !== 'dungeon') return;
    if (this.striking) {
      if (!this.striking.alive || this.monsterAhead(3) !== this.striking) this.stopStrike();
      else if (this.time >= this.nextStrike) {
        const action = this.strikeAction(this.striking);
        if (!action.target) this.stopStrike();
        else if (action.run) {
          this.nextStrike = this.time + 0.2;
          action.run();
          if (this.mode !== 'dungeon') return;
        }
      }
    }
    const lv = this.level;
    for (const c of lv.cells.values()) {
      for (const b of [c.door, c.gate]) {
        if (!b || b.open === b.target) continue;
        const dir = Math.sign(b.target - b.open);
        b.open = Math.max(0, Math.min(1, b.open + dir * DOOR_SPEED * dt));
        if ((dir > 0 && b.open >= b.target) || (dir < 0 && b.open <= b.target)) b.open = b.target;
      }
    }
    updateMonsters(this, dt);
    if (this.mode !== 'dungeon') return;
    for (const m of lv.monsters) {
      m.vx = m.vx === undefined ? m.x + 0.5 : m.vx + (m.x + 0.5 - m.vx) * Math.min(1, dt * 9);
      m.vy = m.vy === undefined ? m.y + 0.5 : m.vy + (m.y + 0.5 - m.vy) * Math.min(1, dt * 9);
    }
    for (const c of this.party) {
      for (const k of Object.keys(c.cond)) {
        if (c.cond[k] === Infinity) continue;
        const before = c.cond[k];
        const left = c.cond[k] = Math.max(0, before - dt);
        // Derive ticks from remaining time so saves preserve the next tick.
        if (k === 'poisoned' && Math.ceil(left / 2) < Math.ceil(before / 2) && c.hp > 1) {
          const loss = Math.min(c.hp - 1, Math.ceil(maxHp(c, this.data) / 40));
          c.hp -= loss;
          c.flash = 0.45;
          this.log(`Poison costs ${c.name} ${Math.ceil(loss)} HP.`, 'bad');
        }
        if (!left) delete c.cond[k];
      }
      c.flash = Math.max(0, c.flash - dt * 3);
      if (c.alive) {
        const mm = maxMp(c);
        if (mm && c.mp < mm) c.mp = Math.min(mm, c.mp + mpRegenPerSec(c) * dt);
      }
    }
    if (this.viewTint) { this.viewTint.t -= dt; if (this.viewTint.t <= 0) this.viewTint = null; }
    this.shake = Math.max(0, this.shake - dt * 2);
    if (this.resting) this.restTick(dt);
    // Keep the last quiet minute, never a moment in the middle of a fight.
    this.saveIn -= dt;
    if (this.saveIn <= 0 && !this.threatNear()) {
      this.saveIn = AUTOSAVE;
      this.emit('save');
    }
  }

  // ── Resting ───────────────────────────────────────────────────────────────
  // Camp in place: HP and mana come back while nothing hostile is near.
  threatNear() {
    const P = this.mover;
    const lv = this.level;
    let dist;
    return lv.monsters.some((m) => {
      if (m.alive && canStrike(lv, m, P)) return true;
      const range = m.awake && !m.guard && !m.guardian ? 7 : 2;
      if (!m.alive || Math.abs(m.x - P.x) + Math.abs(m.y - P.y) > range) return false;
      dist ??= lv.bfs(P.x, P.y, (x, y) => !lv.isSolid(x, y) && !lv.barrierAt(x, y) && !lv.cell(x, y)?.stairs);
      const d = dist[lv.idx(m.x, m.y)];
      return d >= 0 && d <= range;
    });
  }

  toggleRest() {
    if (this.mode !== 'dungeon') return;
    if (this.resting) { this.stopRest('You break camp.'); return; }
    if (this.threatNear()) { this.log('You cannot rest with enemies nearby.', 'bad'); return; }
    this.input.length = 0;
    this.resting = true;
    this.log('You make camp. Time passes quickly. Press R to stop.');
  }

  stopRest(msg) {
    if (!this.resting) return;
    this.resting = false;
    if (msg) this.log(msg);
  }

  restTick(dt) {
    if (this.threatNear()) { this.stopRest('Something is coming. You scramble to your feet.'); return; }
    let full = true;
    for (const c of this.party) {
      if (!c.alive) continue;
      const mh = maxHp(c, this.data), mm = maxMp(c);
      c.hp = Math.min(mh, c.hp + mh * 0.05 * dt);
      if (mm) c.mp = Math.min(mm, c.mp + mm * 0.06 * dt);
      if (c.hp < mh || (mm && c.mp < mm)) full = false;
    }
    if (full) this.stopRest('Rested. The survivors are at full strength.');
  }

  // ── Movement ──────────────────────────────────────────────────────────────
  command(cmd) {
    if (this.mode !== 'dungeon') return;
    this.travelling = false;
    this.stopStrike();
    this.stopRest();
    if (this.mover.busy) { if (this.input.length < 2) this.input.push(cmd); return; }
    this.runCommand(cmd);
  }

  runCommand(cmd) {
    if (cmd.turn) { this.mover.turn(cmd.turn); return; }
    this.step(cmd.move);
  }

  // ── Travel ────────────────────────────────────────────────────────────────
  // Walk to the pinned waypoint over known ground. Any other command, damage
  // or creature in the way hands control back.
  dangerInSight() {
    if (this.threatNear()) return true;
    for (let i = 0; i < 4; i++) if (this.monsterAhead(3, i)) return true;
    return false;
  }

  travel() {
    if (this.mode !== 'dungeon') return false;
    if (this.travelling) { this.travelling = false; return false; }
    const lv = this.level;
    if (!lv.waypoint) { this.log('Pin a destination on the map first (M).'); return false; }
    const path = knownRoute(lv, this.mover, lv.waypoint);
    if (!path) { this.log('No clear way there over ground you know.', 'bad'); return false; }
    if (this.dangerInSight()) { this.log('Not with enemies this near.', 'bad'); return false; }
    this.stopStrike();
    this.stopRest();
    this.input.length = 0;
    this.travelling = true;
    return true;
  }

  stopTravel(msg, cls) {
    if (!this.travelling) return;
    this.travelling = false;
    if (msg) this.log(msg, cls);
  }

  travelStep() {
    const lv = this.level, P = this.mover, point = lv.waypoint;
    if (this.dangerInSight()) return this.stopTravel('Something moves. You stop.', 'bad');
    const path = point && knownRoute(lv, P, point);
    if (!path) return this.stopTravel('The way is barred.');
    if (!path.length) {
      // Face the wall mechanism the waypoint names.
      if (point.dir === undefined || point.dir === P.dir) return this.stopTravel();
      return this.runCommand({ turn: ((point.dir - P.dir) & 3) === 3 ? -1 : 1 });
    }
    const rel = (path[0].dir - P.dir) & 3;
    if (rel) return this.runCommand({ turn: rel === 3 ? -1 : 1 });
    const { x, y } = path[0], c = lv.cell(x, y);
    // Stop in front of stairs, locks and pits: entering is the player's choice.
    if (c?.stairs || c?.door?.locked || c?.pit || (c?.gate && !c.gate.target) || (c?.plate?.armed && !c.plate.hidden)) return this.stopTravel();
    if (lv.barrierAt(x, y)) {
      if (!lv.barrierAt(x, y).target) this.clickBarrier(x, y);
      return;
    }
    this.runCommand({ move: FORWARD });
  }

  step(rel) {
    if (this.party.every((c) => !c.alive)) return;
    const lv = this.level;
    const [nx, ny] = this.mover.target(rel);
    const c = lv.cell(nx, ny);
    if (c && c.stairs) { this.takeStairs(c.stairs); return; }
    const r = this.mover.step(lv, rel);
    if (!r.ok) {
      this.sfx('bump');
      if (r.reason === 'barrier') {
        const b = lv.barrierAt(nx, ny);
        this.log(b && b.locked ? 'The door is locked.' : lv.cell(nx, ny).gate ? 'A portcullis bars the way.' : 'The door is shut.');
      } else if (r.reason === 'monster') {
        const m = lv.monsterAt(nx, ny);
        this.log(`${The(m)} blocks the way.`);
      }
      return;
    }
    this.sfx('step');
    this.count('steps');
    this.onArrive(nx, ny);
  }

  onArrive(x, y) {
    const lv = this.level;
    const c = lv.cell(x, y);
    if (c && c.plate && c.plate.armed) this.triggerPlate(x, y, c.plate);
    if (c && c.items.length) {
      const names = c.items.map((i) => itemDef(i.key)?.name || i.key);
      this.log(`On the floor: ${names.join(', ')}.`);
    }
    const room = lv.meta.rooms?.get(ckey(x, y));
    if (room && room.name !== this.lastRoom) {
      this.lastRoom = room.name;
      this.log(`${room.name}. ${room.desc}`, 'lore');
    } else if (!room) this.lastRoom = null;
    const f = lv.ley[lv.idx(x, y)];
    if (f > 0.9 && this.rng.chance(0.08)) this.log('The stone here is wet with Resonance. Your teeth ache.', 'ley');
  }

  takeStairs(kind) {
    if (kind === 'down') {
      if (this.L >= TOTAL_LEVELS) return;
      this.sfx('stairs');
      this.enterLevel(this.L + 1, 'up');
    } else {
      this.sfx('stairs');
      if (this.L === 1) this.goTown('You climb out of the ruins into grey daylight, and walk back to Oakhaven.');
      else this.enterLevel(this.L - 1, 'down');
    }
  }

  triggerPlate(x, y, plate) {
    const scout = this.party.find((c) => c.alive && (c.cls === 'Rogue' || c.cls === 'Ranger'));
    if (scout && this.rng.d(20) + Math.floor((scout.stats.dex - 10) / 2) >= 14) {
      plate.armed = false;
      this.log(`${scout.name} spots the pressure plate and jams it with a dagger. Disarmed.`, 'good');
      this.sfx('plate');
      return;
    }
    this.sfx('trap');
    this.log('Click. Darts hiss out of the walls.', 'bad');
    for (const c of this.party) {
      if (!c.alive || !this.rng.chance(0.6)) continue;
      this.damageChar(c, Math.max(1, Math.round(this.rng.dice(plate.dmg, 6) * this.hardship.hurt)), 'the trap');
      if (this.mode !== 'dungeon') return;
    }
  }

  // Cells the party can see this frame are written to the automap.
  markSeen(cells = null) {
    const lv = this.level;
    if (!lv) return;
    const mark = (x, y) => { if (lv.inBounds(x, y)) lv.seen[lv.idx(x, y)] = 1; };
    mark(this.mover.x, this.mover.y);
    for (let d = 0; d < 4; d++) mark(this.mover.x + DX[d], this.mover.y + DY[d]);
    if (cells) for (const k of cells) {
      const [x, y] = k.split(',').map(Number);
      mark(x, y);
      // The renderer reports open cells up to and including a closed door.
      // Outline their walls without revealing unseen rooms beyond the door.
      if (lv.barrierAt(x, y)) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DX[d], ny = y + DY[d];
        if (lv.isSolid(nx, ny) || lv.cell(nx, ny)?.stairs) mark(nx, ny);
      }
    }
  }

  // ── Party actions ─────────────────────────────────────────────────────────
  ready(c) { return c.alive && this.time >= c.ready; }

  setCooldown(c, sec) { c.ready = this.time + sec; c.cdTotal = sec; }

  // The first living monster straight ahead within `max` blocks, with clear sight.
  monsterAhead(max, rel = 0) {
    const lv = this.level;
    const d = (this.mover.dir + rel) & 3;
    let x = this.mover.x, y = this.mover.y;
    for (let i = 1; i <= max; i++) {
      x += DX[d]; y += DY[d];
      if (lv.isSolid(x, y) || lv.barrierAt(x, y) || lv.cell(x, y)?.stairs) return null;
      const m = lv.monsterAt(x, y);
      if (m) return m;
    }
    return null;
  }

  guard() {
    if (this.mode !== 'dungeon' || this.guardReady > this.time) return;
    const m = this.monsterAhead(3);
    if (!m || m.held > 0 || !canStrike(this.level, m, this.mover) || !onTarget(m, this.mover)) return;
    this.stopRest();
    this.guardUntil = this.time + GUARD_WINDOW;
    this.guardReady = this.time + GUARD_COOLDOWN;
    this.sfx('swing');
  }

  attack(slot) {
    const c = this.party[slot];
    if (!c || !this.ready(c) || this.mode !== 'dungeon') return;
    this.stopRest();
    const ranged = reach(c) === 'ranged';
    if (!ranged && slot > 1) { this.log(`${c.name} can't reach from the back rank.`); this.setCooldown(c, 0.4); return; }
    const m = this.monsterAhead(ranged ? 3 : 1);
    const cd = attackCooldown(c);
    if (!m) { this.sfx('swing'); this.setCooldown(c, cd * 0.5); return; }
    this.setCooldown(c, cd);
    this.sfx('swing');
    const r = resolvePlayerHit(c, m, this.data, this.rng);
    const style = ranged ? itemKind(c.equip.weapon) : 'melee';
    if (!r.hit) {
      this.alert(m);
      this.log(r.fumble ? `${c.name} fumbles.` : `${c.name} misses ${the(m)}.`);
      this.emit('impact', m, 'Miss', style, slot);
      this.sfx('miss');
      return;
    }
    this.sfx('hit');
    const procs = r.procs.length ? ` (${r.procs.join(', ')})` : '';
    this.log(`${c.name} ${r.crit ? 'CRITS' : 'hits'} ${the(m)} for ${r.dmg}${procs}.`, r.crit ? 'crit' : '');
    if (r.heal) this.healChar(c, r.heal);
    this.damageMonster(m, r.dmg, c, style, r.crit);
  }

  alert(m) {
    if ((m.guardian || m.shooter) && !m.awake && m !== this.monsterAhead(1)) m.tAttack = Math.max(m.tAttack, 1.4);
    m.awake = true;
  }

  damageMonster(m, dmg, by, style = 'spell', crit = false) {
    this.alert(m);
    this.emit('impact', m, dmg, style, this.party.indexOf(by), crit);
    this.count('dealt', Math.min(m.hp, dmg));
    m.hp -= dmg;
    m.flash = m.recoil = 1;
    if (m.hp <= 0) this.killMonster(m, by);
  }

  killMonster(m, by) {
    if (m === this.striking) this.stopStrike();
    const lv = this.level;
    m.alive = false;
    m.hp = 0;
    m.windup = null;
    m.dying = DEATH_TIME;
    this.sfx('monster_die', m);
    this.log(`${The(m)} is destroyed.`, 'good');
    this.flags.kills[m.key] = (this.flags.kills[m.key] || 0) + 1;
    this.questEvent(`kill_${m.key}`);
    this.count('kills');
    this.deed('hunt', m.family);
    const living = this.party.filter((c) => c.alive);
    for (const c of living) for (const msg of gainXp(c, Math.round(m.xp * this.hardship.xp), this.data)) { this.log(msg, 'good'); this.sfx('levelup'); }
    const gb = Math.max(0, ...living.map((c) => this.data.classes.advanced[c.cls]?.[c.adv]?.bonuses?.gil_bonus_pct || 0));
    const gold = Math.round(m.gold * (1 + gb));
    if (gold) { this.gold += gold; this.log(`+${gold} gold.`); this.sfx('coin'); }
    if (by && by.adv) {
      const b = this.data.classes.advanced[by.cls]?.[by.adv]?.bonuses || {};
      if (b.heal_on_kill) this.healChar(by, b.heal_on_kill);
    }
    // Drops (Kaiacord loot tables): one gear roll, one consumable roll; bosses more.
    const cell = lv.ensureCell(m.x, m.y);
    const drops = [...m.carries];
    const tier = m.tier;
    const g = rollLoot(this.data.items.loot.gear, tier, this.rng);
    if (g) drops.push(g);
    const cons = rollLoot(this.data.items.loot.consumable, tier, this.rng);
    if (cons) drops.push(cons);
    if (m.guardian || m.boss) {
      const g2 = rollLoot(this.data.items.loot.gear, tier === 'boss' ? 'boss' : 'deadly', this.rng);
      if (g2) drops.push(g2);
    }
    if (m.rareDrop) drops.push(this.rareDrop(m.rareDrop, tier));
    for (const k of drops.filter(Boolean)) if (itemDef(k)) cell.items.push({ key: k, n: 1 });
    if (drops.length) this.log('Something clatters to the floor.');
    if (m.guardian) {
      this.questEvent('complete_dungeon');
      this.count('guardians');
      this.deed('guardian');
      if (lv.meta.finalBossId === m.id) { this.victory(); return; }
      this.log(lv.meta.kind === 'ruins' ? 'The boss falls. The stair it guarded is clear.' : 'The stair guardian falls. The way down is open.', 'good');
    }
  }

  rareDrop(kind, tier) {
    if (kind === 'gem') return this.rng.weighted(this.data.dungeon.gem_drops);
    if (kind === 'gear') return rollLoot(this.data.items.loot.gear, { trivial: 'easy', easy: 'medium', medium: 'hard', hard: 'deadly', deadly: 'boss', boss: 'boss' }[tier], this.rng);
    if (kind.startsWith('lore:')) {
      const set = kind.slice(5);
      const pages = Object.entries(this.data.lore.pages).filter(([id, p]) => (set === 'any' || p[0] === set) && !this.flags.pagesFound.includes(id));
      return pages.length ? `lore:${this.rng.pick(pages)[0]}` : 'opal';
    }
    return null;
  }

  monsterAttacks(m, inRange = true) {
    const p = this.mover;
    const special = m.windup ? specialAttack(m) : null;
    const dodged = !inRange || !onTarget(m, p);
    if (dodged || (this.guardUntil > this.time && m === this.monsterAhead(3))) {
      if (!dodged) {
        this.guardUntil = 0;
        this.sfx('plate');
        this.emit('impact', m, 'Blocked', 'guard');
      }
      if (special) m.exposed = 1.5;
      this.log(`You ${dodged ? 'dodge' : 'block'} ${the(m)}’s ${special?.name || 'attack'}.${special ? ' Exposed!' : ''}`, 'good');
      return;
    }
    const slots = targetSlots(this.party, p.x, p.y, p.dir, m.x, m.y, this.rng, special?.targets);
    const far = Math.abs(p.x - m.x) + Math.abs(p.y - m.y) > 1;
    this.sfx(far ? 'cast' : 'growl', m);
    if (far) this.emit('shot', m, special);
    const power = (special?.power ?? 1) * strikePower(m, p) * this.hardship.hurt;
    const attacker = special ? `${The(m)}’s ${special.name}` : The(m);
    for (const slot of slots) {
      const c = this.party[slot];
      const r = resolveMonsterHit(m, c, this.data, this.rng, power);
      if (!r.hit) { this.log(`${attacker} misses ${c.name}.`); continue; }
      if (special?.drain) m.hp = Math.min(m.maxHp, m.hp + Math.ceil(Math.min(c.hp, r.dmg) / 3));
      if (special?.condition && r.dmg > 0) c.cond[special.condition] = special.duration;
      this.log(`${attacker} ${r.crit ? 'savages' : 'hits'} ${c.name} for ${r.dmg}.`, 'bad');
      this.damageChar(c, r.dmg, m.name);
      if (this.mode !== 'dungeon') break;
    }
  }

  // Footfalls carry: a hunter can be heard coming before it is seen.
  onMonsterMoved(m) {
    if (m.awake && Math.abs(m.x - this.mover.x) + Math.abs(m.y - this.mover.y) <= 7) this.sfx('step', m, { tread: m.family });
  }

  damageChar(c, dmg, src) {
    if (!c.alive || dmg <= 0) return;
    this.stopRest('The party is attacked!');
    this.stopTravel('You are hurt, and stop.', 'bad');
    this.count('taken', Math.min(c.hp, dmg));
    c.hp -= dmg;
    c.flash = 1;
    this.sfx('hurt');
    this.shake = Math.min(1, this.shake + 0.35);
    if (c.hp <= 0) {
      c.hp = 0;
      c.alive = false;
      c.cond = {};
      this.log(`${c.name} falls to ${src}.`, 'bad');
      this.count('falls');
      this.sfx('death');
      if (this.party.every((p) => !p.alive)) this.blackout();
    }
  }

  healChar(c, n) {
    if (!c.alive) return 0;
    const before = c.hp;
    c.hp = Math.min(maxHp(c, this.data), c.hp + n);
    return Math.ceil(c.hp) - Math.ceil(before);
  }

  // Kaiacord's Blackout: lose 10% XP and 5% gold, wake at the Shrine.
  blackout() {
    this.stopStrike();
    this.mode = 'blackout';
    for (const c of this.party) { c.xp = Math.floor(c.xp * 0.9); c.alive = true; c.hp = 1; c.cond = {}; }
    this.gold = Math.floor(this.gold * 0.95);
    this.travelling = false;
    this.count('blackouts');
    this.emit('mode', 'blackout');
    this.emit('save');
  }

  victory() {
    this.stopStrike();
    this.travelling = false;
    this.mode = 'victory';
    this.flags.victory ||= { time: Math.round(this.flags.stats?.time || 0), difficulty: this.flags.difficulty || 'adventurer' };
    this.emit('mode', 'victory');
    this.emit('save');
  }

  // The mountain grows a new heart. The party keeps everything it carries and
  // knows; the dungeon is dug afresh from a new seed, and meets it as equals.
  descendAgain(seed = (Math.random() * 2 ** 31) | 0) {
    if (this.mode !== 'town' || !this.flags.victory) return false;
    this.seed = seed;
    this.levels = new Map();
    this.L = this.deepest = 0;
    Object.assign(this.flags, { cycle: this.cycle + 1, victory: null, liftStops: [], caravan: null, bounties: null });
    this.goTown('Far below, something that was still begins to beat. The ruins have shifted overnight.', true);
    return true;
  }

  // ── Magic ─────────────────────────────────────────────────────────────────
  partyHasSymbol() { return this.party.some((c) => packHas(c, 'symbol_of_the_silent_ones')) || this.hand?.key === 'symbol_of_the_silent_ones'; }

  bleedHere() {
    const lv = this.level;
    return lv ? lv.ley[lv.idx(this.mover.x, this.mover.y)] : 0;
  }

  areaTargets(kind) {
    if (!this.level) return [];
    const vis = this.emitQuery('visibleCells') || new Set();
    return this.level.monsters.filter(m => m.alive && (kind === 'storm'
      ? vis.has(ckey(m.x, m.y))
      : Math.abs(m.x - this.mover.x) + Math.abs(m.y - this.mover.y) <= 2));
  }

  spellProblem(slot, sp) {
    const c = this.party[slot];
    if (this.mode !== 'dungeon') return 'Cast in the dungeon.';
    if (!c.alive) return `${c.name} has fallen.`;
    if (!this.ready(c)) return `${c.name} is recovering.`;
    if (c.cond.silenced > 0) return `${c.name} cannot find the words.`;
    if (c.mp < sp.mp) return `${c.name} has too little mana.`;
    if (sp.melee && slot > 1) return `${c.name} must be in the front rank for ${sp.name}.`;
    const close = sp.melee || sp.kind === 'drain';
    if (['bolt', 'drain', 'hold'].includes(sp.kind) && !this.monsterAhead(close ? 1 : 3)) {
      return `${sp.name} needs a foe ${close ? 'directly ' : ''}ahead.`;
    }
    if (['storm', 'nova'].includes(sp.kind) && !this.areaTargets(sp.kind).length) {
      return sp.kind === 'storm' ? 'No foes in sight.' : 'No foes within two steps.';
    }
    if (['heal', 'heal_all'].includes(sp.kind) && !this.party.some(p => p.alive && p.hp < maxHp(p, this.data))) {
      return 'No one needs healing.';
    }
    return null;
  }

  cast(slot, id) {
    const c = this.party[slot], sp = SPELLS[id];
    if (!c || !sp || !knownSpells(c).includes(id) || !this.ready(c)) return;
    const problem = this.spellProblem(slot, sp);
    if (problem) return this.log(problem);
    this.stopRest();
    this.travelling = false;
    this.count('spells');
    c.mp -= sp.mp;
    c.lastSpell = id;
    this.setCooldown(c, 1.2 + sp.power * 0.35);
    const field = this.bleedHere();
    const risk = feedbackRisk(field, sp.power, mitigation(c, this.partyHasSymbol()));
    let amp = amplification(field);
    this.sfx('cast');
    if (this.rng.next() < risk) {
      const fb = rollFeedback(this.rng, field);
      this.count('bleeds');
      this.sfx('leybleed');
      this.log(`Ley-Bleed (${bleedLabel(field)}): ${fb.text}`, 'ley');
      this.viewTint = { rgb: [0.7, 0.9, 1.4], t: 0.6 };
      if (fb.cancels) return;
      if (fb.id === 'surge') amp *= 2;
      else this.applyFeedback(fb.id, c, sp, field);
      if (!c.alive || this.mode !== 'dungeon') return;
    }
    this.resolveSpell(c, sp, amp);
  }

  resolveSpell(c, sp, amp) {
    const D = this.data;
    const r = this.rng;
    switch (sp.kind) {
      case 'bolt': case 'drain': {
        const m = this.monsterAhead(sp.melee || sp.kind === 'drain' ? 1 : 3);
        if (!m) { this.log(`${sp.name} finds no target.`); this.sfx('fizzle'); return; }
        let dmg = damageAmount(c, r, sp.dice, amp);
        if (sp.undeadMul && undeadCheck(m, D)) dmg = Math.round(dmg * sp.undeadMul);
        dmg = damageAfterWard(m, dmg);
        this.log(`${c.name}'s ${sp.name} strikes ${the(m)} for ${dmg}.`, 'magic');
        if (sp.kind === 'drain') this.healChar(c, Math.ceil(dmg / 2));
        this.sfx('hit');
        this.damageMonster(m, dmg, c);
        return;
      }
      case 'hold': {
        const m = this.monsterAhead(3);
        if (!m) { this.log(`${sp.name} finds no target.`); return; }
        m.held = sp.dur * amp;
        this.log(`${The(m)} goes still, held in silence.`, 'magic');
        return;
      }
      case 'storm': case 'nova': {
        const targets = this.areaTargets(sp.kind);
        if (!targets.length) { this.log(`${sp.name} crackles over empty stone.`); return; }
        this.log(`${c.name} casts ${sp.name}!`, 'magic');
        for (const m of targets) {
          const dmg = damageAfterWard(m, damageAmount(c, r, sp.dice, amp));
          this.log(`  ${m.name}: ${dmg}.`, 'magic');
          this.damageMonster(m, dmg, c);
          if (this.mode !== 'dungeon') break;
        }
        return;
      }
      case 'heal': {
        const t = this.party.filter((p) => p.alive).sort((a, b) => a.hp / maxHp(a, D) - b.hp / maxHp(b, D))[0];
        const n = this.healChar(t, healAmount(c, r, sp.dice, amp, D));
        this.log(`${c.name}'s ${sp.name} restores ${n} HP to ${t.name}.`, 'magic');
        this.sfx('heal');
        return;
      }
      case 'heal_all': {
        for (const p of this.party) this.healChar(p, healAmount(c, r, sp.dice, amp, D));
        this.log(`${sp.name} washes over the party.`, 'magic');
        this.sfx('heal');
        return;
      }
      case 'ward': case 'bless': case 'buff': {
        const cond = sp.kind === 'ward' ? 'fortified' : sp.kind === 'bless' ? 'blessed' : sp.cond;
        for (const p of this.party) if (p.alive) p.cond[cond] = sp.dur * amp;
        this.log(`${sp.name}: the party is ${cond.replace('_', ' ')}.`, 'magic');
        this.sfx('heal');
        return;
      }
    }
  }

  applyFeedback(id, caster, sp, field) {
    const lv = this.level, r = this.rng, P = this.mover;
    switch (id) {
      case 'backlash': this.damageChar(caster, r.d(6) * sp.power + Math.floor(field * 8), 'Ley backlash'); break;
      case 'hemorrhage': for (const c of this.party) c.mp = Math.floor(c.mp / 2); break;
      case 'silence': for (const c of this.party) if (c.alive) c.cond.silenced = 10; break;
      case 'flare':
        for (const m of lv.monsters) if (m.alive && Math.abs(m.x - P.x) + Math.abs(m.y - P.y) <= 3) m.held = 3;
        this.viewTint = { rgb: [2, 2, 2], t: 0.3 };
        break;
      case 'quake': {
        const n = 1 + Math.floor(field * 3);
        this.sfx('quake');
        this.shake = 1;
        for (const c of this.party) {
          this.damageChar(c, r.dice(n, 6), 'falling stone');
          if (this.mode !== 'dungeon') return;
        }
        for (const m of lv.monsters) if (m.alive && Math.abs(m.x - P.x) + Math.abs(m.y - P.y) <= 2) this.damageMonster(m, r.dice(n, 6), null);
        break;
      }
      case 'phase_slip': {
        const dist = lv.bfs(P.x, P.y, (x, y) => lv.walkable(x, y));
        const opts = [];
        for (let i = 0; i < dist.length; i++) if (dist[i] >= 3 && dist[i] <= 7) opts.push(i);
        if (opts.length) {
          const i = r.pick(opts);
          this.input.length = 0;
          P.place(i % lv.w, Math.floor(i / lv.w), r.int(4));
          this.markSeen();
        }
        break;
      }
      case 'rupture': {
        const cr = (lv.meta.crystals || []).filter((c) => !c.sealed)
          .sort((a, b) => (Math.abs(a.ax - P.x) + Math.abs(a.ay - P.y)) - (Math.abs(b.ax - P.x) + Math.abs(b.ay - P.y)))[0];
        if (cr) { cr.strength += 0.25; cr.tex = 'crystal_cracked'; computeLey(lv, lv.meta.theme, this.L); }
        break;
      }
      case 'echo': {
        for (let d = 0; d < 4; d++) {
          const x = P.x + DX[(P.dir + d) & 3], y = P.y + DY[(P.dir + d) & 3];
          if (lv.walkable(x, y)) {
            const m = harden(makeMonster(this.data, 'aeridorian_echo', x, y, depthOf(this.L, this.cycle)), this.cycle);
            m.awake = true;
            lv.monsters.push(m);
            break;
          }
        }
        break;
      }
      case 'blight_bloom':
        for (const m of lv.monsters) if (m.alive) m.hp = Math.min(m.maxHp, m.hp + Math.ceil(m.maxHp / 4));
        this.viewTint = { rgb: [0.8, 1.3, 0.5], t: 2.5 };
        break;
      case 'whisper': {
        const n = this.data.lore.npcs;
        const lines = [...(n.hooded_figure?.topics || []), ...(n.elara?.topics || []), ...(n.bard?.topics || [])].filter((t) => !t.startsWith('['));
        this.log(`"${r.pick(lines)}"`, 'lore');
        for (const c of this.party) gainXp(c, 10, this.data);
        break;
      }
    }
  }

  // UI-provided queries (e.g. the renderer's visible cells).
  emitQuery(name) { return this.queries?.[name]?.(); }

  // Held inputs are bound to a single enemy. A repeat must never perform a
  // different context action, even when the target dies on the first swing.
  holdStrike(action) {
    if (!action?.target) return;
    this.travelling = false;
    this.striking = action.target;
    this.nextStrike = this.time + (action.run ? 0.33 : 0);
    action.run?.();
  }

  stopStrike() { this.striking = null; }

  strikeAction(target) {
    const close = this.monsterAhead(1) === target;
    const inRange = (a, i) => a.alive && (reach(a) === 'ranged' || (close && i < 2));
    const slot = this.party.findIndex((a, i) => inRange(a, i) && this.ready(a));
    if (slot >= 0) return { label: `Strike · ${this.party[slot].name}`, target, run: () => this.attack(slot) };
    if (!this.party.some(inRange)) return close
      ? { label: 'Swap ranks', run: () => this.emit('inventory', this.party.findIndex(c => c.alive)) }
      : { label: 'Move closer' };
    return { label: 'Recovering', target };
  }

  action() {
    if (this.mode !== 'dungeon') return null;
    const lv = this.level, p = this.mover;
    const [x, y] = p.target(FORWARD);
    const c = lv.cell(x, y);
    const enemy = this.monsterAhead(3);
    if (enemy && lv.monsterAt(x, y) === enemy) return this.strikeAction(enemy);
    if (c?.door?.locked && this.hand?.key === c.door.key) return { label: 'Unlock door', run: () => this.clickBarrier(x, y) };
    if (this.hand) return { label: 'Stow item', run: () => {
      if (!this.stow(this.hand)) return this.log('Every pack is full.');
      this.hand = null;
      this.emit('hand');
    } };
    for (const [tx, ty] of [[p.x, p.y], [x, y]]) {
      const tile = lv.cell(tx, ty);
      if (!tile || lv.barrierAt(tx, ty)) continue;
      if (tile.chest && !tile.chest.opened) return { label: 'Open chest', run: () => this.openChest(tx, ty) };
      if (tile.items.length) return { label: tile.items.length > 1 ? 'Take all' : 'Take item', run: () => {
        // Completing a lore set can itself drop a reward on this tile.
        const items = tile.items.splice(0);
        for (const it of items) if (!this.stow(it)) tile.items.push(it);
        if (tile.items.length < items.length) this.sfx('pickup');
        if (tile.items.length) this.log('Every pack is full. Some items remain on the floor.');
      } };
    }
    const bar = lv.barrierAt(x, y);
    if (bar) {
      if (bar.target === 1) return { label: 'Opening…' };
      return { label: c.gate ? 'Inspect gate' : bar.locked ? 'Unlock door' : 'Open door', run: () => this.clickBarrier(x, y) };
    }
    if (c?.stairs) return { label: c.stairs === 'up' ? 'Ascend' : 'Descend', run: () => this.takeStairs(c.stairs) };
    if (c?.pit) return { label: 'Jump down', run: () => this.command({ move: FORWARD }) };
    const face = (p.dir + 2) & 3;
    const f = lv.face(x, y, face);
    if (f) {
      const labels = { lever: 'Pull lever', button: 'Press button', inscription: 'Read inscription', shrine: 'Visit shrine', lift: 'Board the lift',
        crystal: this.partyHasSymbol() && !f.sealed ? 'Seal crystal' : 'Touch crystal', sconce: 'Inspect sconce' };
      return { label: labels[f.kind], run: () => this.clickFace({ x, y, face, u: 0.5, v: 0.5 }) };
    }
    if (c?.plate?.armed && !c.plate.hidden) return { label: 'Disarm trap', run: () => this.clickFloor(x, y) };
    if (enemy) return this.strikeAction(enemy);
    return { label: 'Listen', run: () => this.listen() };
  }

  // A voluntary hint for long mazes. Give only the first direction along
  // the route to the next prerequisite, without marking unseen squares.
  listen() {
    const hint = this.nextObjective();
    if (!hint) return this.log('Only the sound of your own breathing.', 'lore');
    const { sound, dir, steps } = hint;
    const relative = ['ahead', 'to the right', 'behind you', 'to the left'][(dir - this.mover.dir) & 3];
    const heading = DIR_NAMES[dir].toLowerCase();
    if (!steps && hint.kind === 'key') this.log(`${sound} is right here. Look down.`, 'ley');
    else if (!steps) this.log(`${sound} is right here. Face ${heading}.`, 'ley');
    else this.log(`${sound} echoes from the ${heading}, ${relative}.`, 'ley');
    this.emit('hint', hint);
  }

  nextObjective() {
    const lv = this.level, p = this.mover;
    if (!lv) return null;
    const route = (x, y, kind, sound, facing = p.dir) => {
      const dist = lv.bfs(x, y, (tx, ty) => {
        const c = lv.cell(tx, ty);
        return !lv.isSolid(tx, ty) && !c?.stairs && !c?.pit && !c?.door?.locked && !(c?.gate && !c.gate.target);
      });
      const steps = dist[lv.idx(p.x, p.y)];
      if (steps < 0) return null;
      if (!steps) return { kind, sound, steps, dir: facing };
      for (let i = 0; i < 4; i++) {
        const [nx, ny, dir] = p.target(i);
        if (dist[lv.idx(nx, ny)] === steps - 1) return { kind, sound, steps, dir };
      }
      return null;
    };
    for (const [key, f] of lv.faces) {
      if (f.kind !== 'lever' || f.on) continue;
      const [x, y, d] = key.split(',').map(Number);
      const lever = route(x + DX[d], y + DY[d], 'lever', 'The rattle of a lever chain', (d + 2) & 3);
      if (lever) return lever;
    }
    for (const [key, c] of lv.cells) {
      if (!c.door?.locked) continue;
      const item = c.door.key;
      if (this.hand?.key === item || this.party.some((a) => packHas(a, item))) {
        const [x, y] = key.split(',').map(Number);
        const lock = route(x, y, 'lock', 'The answering hum of the lock');
        if (lock) return lock;
      }
      const holder = lv.monsters.find((m) => m.alive && m.carries.includes(item));
      const carrier = holder && route(holder.x, holder.y, 'carrier', 'A key jangling with each footfall');
      if (carrier) return carrier;
      for (const [pos, tile] of lv.cells) {
        if (!tile.items.some((it) => it.key === item)) continue;
        const [x, y] = pos.split(',').map(Number);
        const drop = route(x, y, 'key', 'The faint chime of a fallen key');
        if (drop) return drop;
      }
    }
    const guardian = lv.monsters.find((m) => m.guardian && m.alive);
    const guard = guardian && route(guardian.x, guardian.y, 'guardian', 'The guardian’s heartbeat');
    return guard || (lv.meta.down ? route(...lv.meta.down, 'stairs', 'Wind from the stairs') : null);
  }

  stow(item) {
    const member = this.party.find((c) => addToPack(c, item.key, item.n));
    if (!member) return false;
    this.log(`${member.name} takes ${itemDef(item.key).name}.`, 'good');
    this.notePage(item.key);
    return true;
  }

  // ── Click-to-interact ─────────────────────────────────────────────────────
  // `hit` is the renderer's raycast result for the clicked view pixel.
  interact(hit) {
    if (this.mode !== 'dungeon' || !hit) return;
    const lv = this.level, P = this.mover;
    const front = [P.x + DX[P.dir], P.y + DY[P.dir]];
    switch (hit.type) {
      case 'sprite': return this.clickSprite(hit.sprite, front);
      case 'door': case 'gate':
        if (hit.dist > REACH_DOOR) return this.log('Too far away.');
        return this.clickBarrier(hit.x, hit.y);
      case 'stairs':
        if (hit.dist > REACH_FACE) return this.log('Stairs, further on.');
        return this.takeStairs(lv.cell(hit.x, hit.y).stairs);
      case 'face':
        if (hit.dist > REACH_FACE) return this.log('Too far away to reach.');
        return this.clickFace(hit);
      case 'floor': {
        const own = hit.x === P.x && hit.y === P.y;
        const ahead = hit.x === front[0] && hit.y === front[1];
        if (!own && !ahead) return;
        return this.clickFloor(hit.x, hit.y);
      }
    }
  }

  clickSprite(s, front) {
    const P = this.mover;
    if (s.kind === 'monster') {
      const m = s.ref;
      this.log(`${m.name} (${m.tier}). ${m.desc}`, 'lore');
      return;
    }
    const near = (s.cx === P.x && s.cy === P.y) || (s.cx === front[0] && s.cy === front[1]);
    if (!near) { this.log('Too far away.'); return; }
    if (s.kind === 'chest') return this.openChest(s.cx, s.cy);
    if (s.kind === 'item') return this.clickFloor(s.cx, s.cy, s.ref);
  }

  clickBarrier(x, y) {
    const c = this.level.cell(x, y);
    if (c.gate) { this.log('A heavy iron portcullis. It will not lift by hand. Somewhere, a lever.'); return; }
    const d = c.door;
    if (d.locked) {
      const holder = this.hand?.key === d.key ? 'hand' : this.party.find((p) => packHas(p, d.key));
      if (!holder) { this.log(`Locked. The keyhole wants a ${itemDef(d.key).name}.`); this.sfx('bump'); return; }
      if (holder === 'hand') this.hand = null; else removeFromPack(holder, d.key);
      d.locked = false;
      d.deco = null;
      this.sfx('key');
      this.log(`The ${itemDef(d.key).name} turns. The lock gives.`, 'good');
      this.emit('hand');
    }
    if (d.target < 1 && this.level.monsterAt(x, y)) return;
    d.target = d.target >= 1 ? 0 : 1;
    if (d.target === 0 && (this.level.monsterAt(x, y) || (this.mover.x === x && this.mover.y === y))) { d.target = 1; return; }
    this.sfx('door');
  }

  clickFace(hit) {
    const lv = this.level;
    const f = lv.face(hit.x, hit.y, hit.face);
    if (!f) { this.log('Cold stone.'); return; }
    const inRect = (u0, u1, v0, v1) => hit.u >= u0 && hit.u <= u1 && hit.v >= v0 && hit.v <= v1;
    switch (f.kind) {
      case 'lever': {
        if (!inRect(0.3, 0.72, 0.1, 1)) return this.log('Cold stone.');
        f.on = !f.on;
        f.tex = f.on ? 'lever_down' : 'lever_up';
        const [gx, gy] = f.target.split(',').map(Number);
        const g = lv.cell(gx, gy).gate;
        g.target = f.on ? 1 : 0;
        if (!f.on && (lv.monsterAt(gx, gy) || (this.mover.x === gx && this.mover.y === gy))) g.target = 1;
        this.sfx('lever');
        this.sfx('gate');
        this.log(f.on ? 'You haul the lever down. Somewhere, chains run and iron grinds upward.' : 'The lever snaps back. Iron slams down in the distance.');
        return;
      }
      case 'button': {
        if (!inRect(0.3, 0.7, 0.3, 0.75)) return this.log('Cold stone.');
        if (f.on) return this.log('The button is already pressed in.');
        f.on = true;
        f.tex = 'button_on';
        this.sfx('button');
        const [sx, sy] = f.opens.split(',').map(Number);
        lv.setOpen(sx, sy);
        const c = lv.ensureCell(sx, sy);
        if (c.secret) { c.items.push(...c.secret.items); c.secret = null; }
        computeLey(lv, lv.meta.theme, this.L);
        this.sfx('gate');
        this.count('niches');
        this.deed('niche');
        this.log('Click. A section of wall grinds aside, revealing a hidden niche.', 'good');
        return;
      }
      case 'crystal': return this.clickCrystal(f);
      case 'lift': this.emit('lift'); return;
      case 'shrine': return this.clickShrine(f);
      case 'inscription':
        if (!inRect(0.1, 0.9, 0.15, 0.85)) return this.log('Cold stone.');
        this.log(f.text, 'lore');
        return;
      case 'sconce': this.log('A sconce. The flame burns without consuming anything.'); return;
      default: this.log('Cold stone.');
    }
  }

  clickCrystal(f) {
    if (f.sealed) { this.log('The crystal is dark and quiet. Silenced.'); return; }
    if (!f.touched) this.deed('crystal');
    this.questEvent('look_crystals');
    if (this.hand?.key === 'symbol_of_the_silent_ones' || this.partyHasSymbol()) {
      f.sealed = f.touched = true;
      f.tex = 'crystal_sealed';
      this.count('sealed');
      computeLey(this.level, this.level.meta.theme, this.L);
      this.sfx('seal');
      this.log('You press the Symbol to the fracture. Flame, stone, silence. The crystal goes dark, and the Bleed here ebbs.', 'good');
      for (const c of this.party) for (const m of gainXp(c, 40 + this.L * 4, this.data)) this.log(m, 'good');
      return;
    }
    // Kaiacord's Crystal Resonance event: an INT check.
    const best = this.party.filter((c) => c.alive).sort((a, b) => b.stats.int - a.stats.int)[0];
    if (!best) return;
    if (f.touched) { this.log('The crystal hums at a frequency that moves through bone. It will not answer twice.'); return; }
    f.touched = true;
    if (this.rng.d(20) + Math.floor((best.stats.int - 10) / 2) >= 12) {
      this.log(`${best.name} reaches toward it. Something opens briefly, and closes.`, 'ley');
      for (const c of this.party) gainXp(c, 25 + this.L * 3, this.data);
    } else {
      this.log(`${best.name} reaches toward it. It pushes back. Not violently. Just: no.`, 'ley');
      this.damageChar(best, this.rng.d(6) + Math.floor(this.L / 10), 'the crystal');
    }
  }

  clickShrine(f) {
    const D = this.data;
    if (f.sealed && !f.opened) {
      if (this.partyHasSymbol()) {
        f.opened = true;
        f.tex = 'seal_awake';
        this.sfx('seal');
        this.log(D.dungeon.shrine_unlocked, 'lore');
        for (const c of this.party) { if (c.alive) c.cond.blessed = 120; for (const m of gainXp(c, 150, D)) this.log(m, 'good'); }
        this.log('The party is Blessed. (+150 XP)', 'good');
        const page = this.rareDrop('lore:aeridor', 'hard');
        if (page) this.addItemToParty(page);
        return;
      }
      if (!f.used) {
        f.used = true;
        this.healParty(0.5);
        this.log('A candle burns beside a circular seal. Its warmth eases your wounds.', 'good');
      }
      this.log(D.dungeon.shrine_sealed, 'lore');
      return;
    }
    if (f.used && (!f.sealed || f.opened)) { this.log(D.dungeon.shrine_completed, 'lore'); return; }
    f.used = true;
    f.tex = 'seal_spent';
    this.healParty(0.6);
    this.sfx('heal');
    this.log('You kneel at the shrine. The candle gutters, and your wounds close.', 'good');
  }

  healParty(frac) {
    for (const c of this.party) if (c.alive) { this.healChar(c, Math.ceil(maxHp(c, this.data) * frac)); c.cond.poisoned && delete c.cond.poisoned; }
  }

  openChest(x, y) {
    const c = this.level.cell(x, y);
    if (!c || !c.chest) return;
    if (c.chest.opened) return;
    c.chest.opened = true;
    this.lid = { x, y, at: this.time };   // the view plays it out; only the loot stays
    this.count('chests');
    this.deed('chest');
    const t = c.chest.tier;
    const loot = [rollLoot(this.data.items.loot.gear, t, this.rng), rollLoot(this.data.items.loot.consumable, t, this.rng), rollLoot(this.data.items.loot.consumable, t, this.rng), ...c.chest.extra].filter(Boolean);
    const gold = this.rng.range(10, 30) * (1 + Math.floor(this.L / 5));
    this.gold += gold;
    for (const k of loot) if (itemDef(k)) c.items.push({ key: k, n: 1 });
    this.sfx('coin');
    this.log(`The chest creaks open: ${gold} gold${loot.length ? ', and ' + loot.map((k) => itemDef(k)?.name).join(', ') : ''}.`, 'good');
  }

  clickFloor(x, y, item = null) {
    const lv = this.level;
    const c = lv.ensureCell(x, y);
    if (this.hand) {
      if (lv.isSolid(x, y) || lv.barrierAt(x, y)) return;
      if (c.pit) return this.log('It would be gone for good down there.');
      c.items.push(this.hand);
      this.log(`Dropped ${itemDef(this.hand.key).name}.`);
      this.hand = null;
      this.emit('hand');
      return;
    }
    if (c.items.length) {
      const index = item ? c.items.indexOf(item) : c.items.length - 1;
      if (index < 0) return;
      this.hand = c.items.splice(index, 1)[0];
      this.sfx('pickup');
      this.log(`Picked up ${itemDef(this.hand.key).name}. Click a party member to stow it.`);
      this.notePage(this.hand.key);
      this.emit('hand');
      return;
    }
    if (c.plate && c.plate.armed) {
      const s = this.party.find((p) => p.alive && (p.cls === 'Rogue' || p.cls === 'Ranger'));
      if (!s) { this.log('A pressure plate. Better not.'); return; }
      if (this.rng.d(20) + Math.floor((s.stats.dex - 10) / 2) >= 12) { c.plate.armed = false; this.log(`${s.name} wedges the plate. Disarmed.`, 'good'); this.sfx('plate'); }
      else { this.log(`${s.name} slips. The plate clicks.`, 'bad'); this.triggerPlate(x, y, { ...c.plate, armed: true }); c.plate.armed = false; }
    }
  }

  addItemToParty(key) {
    if (this.stow({ key, n: 1 })) return true;
    this.level?.ensureCell(this.mover.x, this.mover.y).items.push({ key, n: 1 });
    return false;
  }

  // Lore Codex: completing a set pays out once (Kaiacord lore.py).
  notePage(key) {
    if (!key.startsWith('lore:')) return;
    const id = key.slice(5);
    if (this.flags.pagesFound.includes(id)) return;
    this.flags.pagesFound.push(id);
    const set = this.data.lore.pages[id][0];
    this.log(`Lore Codex: "${this.data.lore.pages[id][1]}" added.`, 'lore');
    const ids = Object.entries(this.data.lore.pages).filter(([, p]) => p[0] === set).map(([i]) => i);
    if (ids.every((i) => this.flags.pagesFound.includes(i)) && !this.flags.setsDone.includes(set)) {
      this.flags.setsDone.push(set);
      const [name, , gold, xp, item] = this.data.lore.sets[set];
      this.gold += gold;
      for (const c of this.party) gainXp(c, xp, this.data);
      this.addItemToParty(item);
      this.log(`${name} is complete: +${gold} gold, +${xp} XP.`, 'good');
    }
  }

  // ── Items ─────────────────────────────────────────────────────────────────
  itemProblem(c, key) {
    const d = itemDef(key);
    if (key.startsWith('lore:') || (key === 'phoenix_feather' && this.party.some(p => !p.alive))) return null;
    if (!c.alive) return `${c.name} has fallen.`;
    if (d.hp_restore && c.hp >= maxHp(c, this.data)) return `${c.name} is at full health.`;
    if (key === 'ether' && c.mp >= maxMp(c)) return `${c.name} needs no mana.`;
    if (d.on_use === 'cure_poison' && !c.cond.poisoned) return `${c.name} is free of poison.`;
    if (d.on_use === 'smoke_bomb' && !this.areaTargets('nova').length) return 'No foes within two steps.';
    return null;
  }

  // The field kit draws from all four packs without moving an item to
  // the recipient first. Keep individual stacks in place for trading.
  supplies() {
    const stock = new Map();
    for (const member of this.party) for (const it of member.pack) {
      if (!it) continue;
      const d = itemDef(it.key);
      if (d.hp_restore || it.key === 'ether' || d.on_use === 'cure_poison') {
        stock.set(it.key, (stock.get(it.key) || 0) + it.n);
      }
    }
    return stock;
  }

  supplyEffect(key, c) {
    if (key === 'phoenix_feather') return c.alive ? null : `Revive · ${Math.min(maxHp(c, this.data), 50)} HP`;
    if (this.itemProblem(c, key)) return null;
    const d = itemDef(key);
    if (d.on_use === 'cure_poison') return 'Cure poison';
    if (key === 'ether') return `+${Math.min(20, maxMp(c) - Math.floor(c.mp))} MP`;
    if (d.hp_restore) {
      const n = Math.min(maxHp(c, this.data) - Math.ceil(c.hp), Math.round(d.hp_restore * healingMultiplier(c, this.data)));
      return n > 0 ? `+${n} HP` : null;
    }
    return null;
  }

  useSupply(key, c) {
    if (!this.party.includes(c) || !this.supplies().has(key) || !this.supplyEffect(key, c)) return false;
    const owner = packHas(c, key) ? c : this.party.find(p => packHas(p, key));
    this.useItem(owner, owner.pack.findIndex(it => it?.key === key), c);
    if (this.mode === 'town') this.emit('save');
    return true;
  }

  // Use a consumable from a member's pack (effects from Kaiacord's on_use set).
  useItem(owner, idx, c = owner) {
    const it = owner.pack[idx];
    if (!it) return;
    const d = itemDef(it.key);
    const D = this.data;
    const problem = this.itemProblem(c, it.key);
    if (problem) return this.log(problem);
    const consume = () => { it.n--; if (it.n <= 0) owner.pack[idx] = null; };
    if (it.key.startsWith('lore:')) { this.log(`${d.name}: ${d.description}`, 'lore'); return; }
    if (it.key === 'phoenix_feather') {
      const dead = !c.alive ? c : this.party.find((p) => !p.alive);
      if (dead) { dead.alive = true; dead.hp = Math.min(maxHp(dead, D), 50); this.log(`${dead.name} gasps back to life.`, 'good'); this.sfx('heal'); consume(); return; }
    }
    if (d.hp_restore) {
      const mult = healingMultiplier(c, D);
      const n = this.healChar(c, Math.round(d.hp_restore * mult));
      this.log(`${c.name} uses ${d.name}: +${n} HP.`, 'good');
      this.sfx('heal');
      consume();
      return;
    }
    switch (it.key) {
      case 'ether': c.mp = Math.min(maxMp(c), c.mp + 20); this.log(`${c.name} drinks the Ether. Mental clarity returns.`, 'good'); consume(); return;
      case 'aeridor_shard': case 'deep_fragment': case 'mountain_shard': {
        if (this.mode !== 'dungeon') break;
        const lv = this.level, P = this.mover;
        const dist = lv.bfs(P.x, P.y);
        lv.dampening ??= new Map();
        for (let i = 0; i < dist.length; i++) if (dist[i] >= 0 && dist[i] <= 3) {
          lv.dampening.set(i, (lv.dampening.get(i) || 0) + Math.min(0.3, lv.ley[i]));
        }
        computeLey(lv, lv.meta.theme, this.L);
        this.log(`The ${d.name} drinks the Bleed around you and goes dark.`, 'ley');
        consume();
        return;
      }
      case 'torch': case 'lightstone':
        for (const p of this.party) p.cond.torchlit = it.key === 'lightstone' ? Infinity : Math.max(300, p.cond.torchlit || 0);
        this.log(it.key === 'lightstone' ? 'The Lightstone glows. It will not go out.' : 'The torch catches.', 'good');
        if (it.key === 'torch') consume();
        return;
      case 'adventurers_pack':
        if (!exchangeItems([c], [it.key], ['bandage', 'healing_herb', 'torch'])) return this.log('Make room in the pack first.');
        this.log('Bandage, Healing Herb, Torch.');
        return;
    }
    switch (d.on_use) {
      case 'atk_boost': c.cond.embered = 90; this.log(`${c.name} is Embered (+2 ATK).`, 'good'); consume(); return;
      case 'def_boost': c.cond.fortified = 90; this.log(`${c.name} is Fortified (+2 DEF).`, 'good'); consume(); return;
      case 'cure_poison': delete c.cond.poisoned; this.log(`${c.name} is cured.`, 'good'); consume(); return;
      case 'luck_roll_bonus': c.cond.lucky = 60; this.log(`${c.name} feels Lucky (+1 to hit).`, 'good'); consume(); return;
      case 'xp_boost': c.cond.xp_boost = 180; this.log(`${c.name} will learn faster for a while (+25% XP).`, 'good'); consume(); return;
      case 'hunt_bonus': c.cond.hunters_focus = 60; this.log(`${c.name} narrows their eyes (+2 to hit).`, 'good'); consume(); return;
      case 'smoke_bomb':
        if (this.mode === 'dungeon') for (const m of this.level.monsters) if (m.alive && Math.abs(m.x - this.mover.x) + Math.abs(m.y - this.mover.y) <= 2) m.held = 4;
        this.log('Smoke fills the corridor. Nothing near you can see.', 'good'); consume(); return;
    }
    this.log(`${d.name}. ${d.description || ''}`.trim());
  }

  // ── Quests (Kaiacord quest_registry, the tasks this game can track) ───────
  questEvent(task) {
    for (const [id, st] of Object.entries(this.flags.quests)) {
      if (st.state !== 'active') continue;
      const q = this.data.lore.quests[id];
      if (q.tasks.includes(task) && !st.done.includes(task)) {
        st.done.push(task);
        this.log(`Quest "${q.name}": ${task.replace(/_/g, ' ')} done.`, 'good');
      }
    }
  }

  completeQuest(id) {
    const q = this.data.lore.quests[id];
    const st = this.flags.quests[id];
    if (st.state !== 'active') return false;
    const r = q.rewards;
    if (r.item && itemDef(r.item) && !this.stow({ key: r.item, n: 1 })) {
      this.log('Free a pack slot and speak again to claim your reward.', 'bad');
      return false;
    }
    st.state = 'done';
    this.gold += r.gold || 0;
    for (const c of this.party) for (const m of gainXp(c, r.xp || 0, this.data)) this.log(m, 'good');
    this.log(q.completion_msg, 'lore');
    return true;
  }

  // ── Info for the UI ───────────────────────────────────────────────────────
  compass() { return DIR_NAMES[this.mover.dir]; }
  floorLabel() { return this.level ? this.level.meta.name : 'Oakhaven'; }
  charTitle(c) { return `(${title(c, this.data)}) ${klass(c)}`; }
  advanceChar(c, choice) { const o = advance(c, choice, this.data); if (o) this.log(`${c.name}: ${o.flavor}`, 'lore'); }
  levelInfo(L) { return levelInfo(L, this.data); }
  lootTier(L) { return lootTier(L); }
}

export { FORWARD, TOTAL_LEVELS };
