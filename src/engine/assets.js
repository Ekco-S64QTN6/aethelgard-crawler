// Asset manifest: assets/generated/manifest.json is always present (original
// procedural art). assets/imported/manifest.json is the optional classic pack
// built from Dungeon Hack+ by tools/import_dhplus.py; when enabled it is
// layered over the generated pack (walls + backdrops, monsters, portraits, sfx).
import { textureFromImage } from './renderer.js';

const BASE = 'assets/';

function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`image ${src}`));
    img.src = BASE + src;
  });
}

async function json(path) {
  try { const r = await fetch(BASE + path); return r.ok ? r.json() : null; } catch { return null; }
}

export async function loadManifests() {
  const gen = await json('generated/manifest.json');
  if (!gen) throw new Error('assets/generated/manifest.json missing: run `npm run assets`');
  const classic = await json('imported/manifest.json');
  return { gen, classic };
}

export class Assets {
  constructor() {
    this.tex = new Map();     // src -> texture {w,h,px}
    this.img = new Map();     // src -> HTMLImageElement (for DOM icons)
  }

  async loadAll(srcs) {
    const uniq = [...new Set(srcs.filter(Boolean))].filter((s) => !this.tex.has(s));
    await Promise.all(uniq.map(async (s) => {
      try {
        const im = await loadImage(s);
        this.img.set(s, im);
        this.tex.set(s, textureFromImage(im));
      } catch (e) { console.warn(e.message); }
    }));
  }

  t(src) { return this.tex.get(src); }

  icon(kind, manifest) {
    const icon = !manifest.classic && this.art?.treasures?.[ICONS.indexOf(kind)];
    return icon || this.t(this.iconPath(kind, manifest));
  }

  iconPath(kind, manifest) {
    const fallback = { mace: 'weapon', bandage: 'herb', axe: 'weapon', dagger: 'weapon', greatsword: 'weapon', spear: 'weapon',
      wand: 'staff', orb: 'staff', robe: 'armor', hood: 'head', crown: 'head', amulet: 'accessory' };
    return manifest.icons[kind] || manifest.icons[fallback[kind]] || manifest.icons.bag;
  }

  iconUrl(kind, manifest) {
    return this.icon(kind, manifest)?.url || BASE + this.iconPath(kind, manifest);
  }

  // Decode the painted sheets once (tools/pack_art.py makes them). Keep the
  // procedural textures in place if a sheet is unavailable, and leave imported
  // packs independent.
  async loadArt() {
    if (this.art) return this.art;
    this.art = {};
    await Promise.all(Object.entries(SHEETS).map(async ([name, [cols, rows]]) => {
      try {
        const img = await loadImage(`art/${name}.webp`);
        const w = Math.floor(img.width / cols), h = Math.floor(img.height / rows);
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        this.art[name] = Array.from({ length: cols * rows }, (_, i) => {
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, i % cols * w, Math.floor(i / cols) * h, w, h, 0, 0, w, h);
          const px = new Uint32Array(ctx.getImageData(0, 0, w, h).data.buffer);
          return { w, h, px, url: name === 'treasures' ? cv.toDataURL() : null };
        });
      } catch (e) { console.warn(e.message); }
    }));
    return this.art;
  }
}

// Variants of the illustrated crystal: one split by a hot fracture, one silenced.
function recolor(tex, fn) {
  const px = tex.px.map((c, i) => {
    if (!(c >>> 24)) return c;
    const [r, g, b] = fn(c & 255, (c >>> 8) & 255, (c >>> 16) & 255, i % tex.w, Math.floor(i / tex.w)).map((v) => Math.max(0, Math.min(255, Math.round(v))));
    return ((c & 0xff000000) | (b << 16) | (g << 8) | r) >>> 0;
  });
  return { w: tex.w, h: tex.h, px };
}

const cracked = (tex) => recolor(tex, (r, g, b, x, y) => {
  // Two jagged veins, brightest at their centre.
  const u = x / tex.w, v = y / tex.h, saw = Math.abs(((v * 9) % 1) - 0.5) * 0.09;
  const d = Math.min(Math.abs(u - 0.5 - saw + 0.02), Math.abs(u - 0.36 - v * 0.2 + saw));
  const k = Math.max(0, 1 - d * 26);
  return [r + (255 - r) * k, g * (1 - k * 0.6) + 60 * k, b * (1 - k * 0.2) + 40 * k];
});
const silenced = (tex) => recolor(tex, (r, g, b) => { const l = (r * 0.3 + g * 0.5 + b * 0.2) * 0.42; return [l * 0.92 + 8, l + 10, l * 1.12 + 14]; });

const FAMILIES = ['undead', 'construct', 'beast', 'ooze', 'dragon', 'elemental', 'demon', 'insect', 'plant', 'horror', 'giant', 'humanoid'];
export const ICONS = ['weapon', 'bow', 'staff', 'armor', 'head', 'boots', 'accessory', 'potion', 'ether', 'elixir',
  'herb', 'gem', 'key', 'page', 'shard', 'torch', 'coin', 'bag', 'bandage', 'mace',
  'axe', 'dagger', 'greatsword', 'spear', 'wand', 'orb', 'robe', 'hood', 'crown', 'amulet'];
// Each painted sheet's columns and rows. Masonry holds four walls a theme,
// paving two floors and a ceiling.
const SHEETS = { masonry: [4, 6], paving: [3, 6], creatures: [4, 4], bestiary: [4, 4], wilds: [6, 5], portals: [4, 2], fittings: [4, 3], treasures: [5, 6] };
const THEMES = ['aeridor', 'tunnels', 'bones', 'forge', 'deep', 'heart'];
// What the dark is made of, and the colour of the party's torch against it.
const MOODS = {
  aeridor: { fog: [3, 4, 6], torch: [1.04, 0.92, 0.81] }, tunnels: { fog: [3, 2, 1], torch: [1.14, 0.88, 0.71] },
  bones: { fog: [4, 3, 2], torch: [1.12, 0.9, 0.72] }, forge: { fog: [7, 2, 0], torch: [1.12, 0.88, 0.7] },
  deep: { fog: [2, 1, 5], torch: [0.98, 0.92, 0.9] }, heart: { fog: [6, 1, 2], torch: [1.08, 0.88, 0.78] },
};
const PORTALS = { doors: ['door_aeridor', 'door_wood', 'door_iron', , , 'portcullis'], decor: [, , , 'stairs_up', 'stairs_down', , 'lift'] };
const FITTINGS = ['lever_up', 'lever_down', 'button_off', 'button_on', 'keyhole', 'inscription', 'seal_sealed', 'seal_awake', 'seal_spent'];

export function illustratedSprites(assets, manifest) {
  const sheet = assets.art?.creatures;
  if (!sheet || manifest.classic) return;
  FAMILIES.forEach((family, i) => { manifest.monsterVariants[family][0].sprite = sheet[i]; });
  manifest.chests = sheet.slice(12, 14);
}

// Resolve the active manifest: generated, optionally overlaid with classic.
export function resolveManifest({ gen, classic }, useClassic) {
  const m = JSON.parse(JSON.stringify(gen));
  m.monsterVariants = Object.fromEntries(Object.entries(gen.monsters).map(([f, src]) => [f, [{ front: src, attack: src }]]));
  m.packName = 'Original';
  if (!useClassic || !classic) return m;
  m.classic = true;
  m.packName = 'Classic (Dungeon Hack+)';
  for (const [t, v] of Object.entries(classic.themes || {})) Object.assign(m.themes[t], v);
  Object.assign(m.decor, classic.decor || {});
  for (const [f, list] of Object.entries(classic.monsters || {})) if (list.length) m.monsterVariants[f] = list;
  if (classic.portraits?.length) m.portraits = [...classic.portraits, ...m.portraits];
  Object.assign(m.sfx, classic.sfx || {});
  m.credits = classic.credits;
  return m;
}

export function manifestSources(m) {
  const s = [];
  for (const t of Object.values(m.themes)) s.push(t.wall, t.floor, t.ceil, t.backdrop);
  s.push(...Object.values(m.doors), ...Object.values(m.decor), ...Object.values(m.floor_decor), ...Object.values(m.objects), ...Object.values(m.icons));
  for (const list of Object.values(m.monsterVariants)) for (const v of list) s.push(v.front, v.attack);
  return s;
}

// Texture set for one theme, in the shape the renderer expects.
export function themeTextures(assets, m, theme) {
  const th = m.themes[theme];
  const T = (src) => assets.t(src);
  const decor = {};
  for (const [k, v] of Object.entries(m.decor)) decor[k] = T(v);
  const doors = {};
  for (const [k, v] of Object.entries(m.doors)) doors[k] = T(v);
  const art = (!m.classic && assets.art) || {}, { masonry, paving, creatures, portals, fittings } = art;
  const row = THEMES.indexOf(theme);
  if (portals) {
    PORTALS.doors.forEach((name, i) => { doors[name] = portals[i]; });
    PORTALS.decor.forEach((name, i) => { decor[name] = portals[i]; });
  }
  if (fittings) FITTINGS.forEach((name, i) => { decor[name] = fittings[i]; });
  if (creatures) {
    decor.sconce = creatures[14];
    decor.crystal = creatures[15];
    decor.crystal_cracked = art.cracked ||= cracked(creatures[15]);
    decor.crystal_sealed = art.silenced ||= silenced(creatures[15]);
  }
  const own = paving?.slice(row * 3, row * 3 + 3);
  return {
    wall: masonry?.[row * 4] || T(th.wall), walls: masonry?.slice(row * 4, row * 4 + 4),
    floor: own?.[0] || T(th.floor), floors: own?.slice(0, 2), ceil: own?.[2] || T(th.ceil), backdrop: th.backdrop ? T(th.backdrop) : null,
    fog: m.classic ? th.fog || [0, 0, 0] : MOODS[theme].fog, torch: m.classic ? undefined : MOODS[theme].torch, doors, decor,
    plate: fittings?.[9] || T(m.floor_decor.plate), pit: fittings?.[10] || T(m.floor_decor.pit),
  };
}
