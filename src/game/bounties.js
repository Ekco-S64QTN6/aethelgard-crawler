// Work from the Oakhaven notice board. Three jobs are always posted, count
// themselves while the party explores, and are paid out at the board. A job is
// derived from the campaign seed and its serial number, so a reload can never
// reroll it.
import { Rng, hashStr } from '../core/rng.js';
import { TOTAL_LEVELS, depthOf, levelInfo, lootTier, rollLoot } from './levelgen.js';
import { itemDef } from './items.js';

export const BOARD_SIZE = 3;

const BANDS = {
  aeridor: ['undead', 'construct', 'beast', 'humanoid'],
  tunnels: ['beast', 'humanoid', 'insect', 'undead', 'giant'],
  bones: ['undead', 'insect', 'beast', 'construct'],
  forge: ['construct', 'dragon', 'elemental', 'humanoid'],
  deep: ['horror', 'dragon', 'undead', 'demon'],
  heart: ['horror', 'demon', 'dragon', 'undead'],
};
const PLURAL = { undead: 'undead', construct: 'constructs', beast: 'beasts', ooze: 'oozes', dragon: 'dragons', elemental: 'elementals',
  demon: 'demons', insect: 'crawling things', plant: 'blighted plants', horror: 'horrors', giant: 'giants', humanoid: 'raiders and outcasts' };

const JOBS = {
  hunt: { from: 'The Watchtower', n: [6, 10], pay: 1.1,
    text: (j) => `Put down ${j.n} ${PLURAL[j.of]}.`, why: 'They have started coming up the stairs at night.' },
  guardian: { from: 'Elder Elara', n: [2, 3], pay: 1.5,
    text: (j) => `Defeat ${j.n} stair guardians.`, why: '“Do not ask me who posted them there.”' },
  depth: { from: 'The Ironclad Guild', n: [1, 1], pay: 1.4,
    text: (j) => `Reach ${j.place}.`, why: 'The Guild pays for a chart of every floor it lost.' },
  chest: { from: 'Old Man Hemlock', n: [2, 4], pay: 0.9,
    text: (j) => `Open ${j.n} chests below.`, why: '“I only want to know what they were keeping.”' },
  crystal: { from: 'Sister Maren', n: [2, 4], pay: 1,
    text: (j) => `Touch or seal ${j.n} fractured crystals.`, why: 'The herbs on the south wall lean toward the ruins now.' },
  niche: { from: 'The Hooded Figure', n: [1, 2], pay: 1.2,
    text: (j) => `Find ${j.n === 1 ? 'a hidden niche' : `${j.n} hidden niches`}.`, why: '“Listen to the wall. One stone is lying.”' },
};

// What the job pays follows the deepest floor the party had seen when it was posted.
export function makeJob(game, serial) {
  const rng = new Rng(hashStr(`bounty:${game.seed}:${serial}`));
  const at = Math.max(1, Math.min(TOTAL_LEVELS, game.deepest || 1)), danger = depthOf(at, game.cycle);
  const types = Object.keys(JOBS).filter((t) => t !== 'depth' || at < TOTAL_LEVELS - 1);
  // Two postings of one kind on the same board would count twice.
  const open = (game.flags.bounties?.jobs || []).map((j) => j.type);
  const type = rng.pick(types.filter((t) => !open.includes(t)));
  const spec = JOBS[type];
  const job = { serial, type, n: rng.range(...spec.n), have: 0 };
  if (type === 'hunt') job.of = rng.pick(BANDS[levelInfo(at, game.data).theme]);
  if (type === 'depth') {
    job.floor = Math.min(TOTAL_LEVELS, at + rng.range(2, 4));
    job.place = levelInfo(job.floor, game.data).name;
  }
  job.gold = Math.round((40 + danger * 22) * spec.pay * (0.9 + rng.next() * 0.3) / 5) * 5;
  job.xp = Math.round((40 + danger * 26) * spec.pay / 5) * 5;
  if (rng.chance(0.4)) {
    const item = rollLoot(game.data.items.loot.consumable, lootTier(danger), rng);
    if (item && itemDef(item)) job.item = item;
  }
  return job;
}

export function describeJob(job) {
  const spec = JOBS[job.type];
  return { from: spec.from, text: spec.text(job), why: spec.why, done: job.have >= job.n };
}

// Swap a posting for the next one, whatever its progress.
export function dropJob(game, serial) {
  const board = game.flags.bounties;
  board.jobs = board.jobs.filter((j) => j.serial !== serial);
  return postJobs(game);
}

// Keep the board full. Called on every return to Oakhaven, and for older saves.
export function postJobs(game) {
  const board = game.flags.bounties ||= { next: 0, paid: 0, jobs: [] };
  while (board.jobs.length < BOARD_SIZE) board.jobs.push(makeJob(game, board.next++));
  return board;
}

// Count one deed toward the open jobs. Returns the jobs it completed.
export function countDeed(game, type, detail) {
  const done = [];
  for (const job of game.flags.bounties?.jobs || []) {
    if (job.type !== type || job.have >= job.n) continue;
    if (type === 'hunt' && job.of !== detail) continue;
    if (type === 'depth' && detail < job.floor) continue;
    job.have++;
    if (job.have >= job.n) done.push(job);
  }
  return done;
}
