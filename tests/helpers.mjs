import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadData } from '../src/game/data.js';
import { initItems } from '../src/game/items.js';
import { Rng } from '../src/core/rng.js';
import { Game } from '../src/game/game.js';
import { DEFAULT_PARTY, createCharacter } from '../src/game/party.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let cached = null;

export async function data() {
  if (!cached) {
    cached = await loadData(async (p) => JSON.parse(await readFile(path.join(ROOT, p), 'utf8')));
    initItems(cached);
  }
  return cached;
}

export async function newGame(seed = 7) {
  const D = await data(), rng = new Rng(seed);
  const g = new Game(D, { seed, rng });
  g.startNew(DEFAULT_PARTY.map(hero => createCharacter({ ...hero, portrait: 'p.png' }, D, rng)));
  return g;
}
