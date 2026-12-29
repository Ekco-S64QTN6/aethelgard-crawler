// The second creature atlas gives recurring enemies and the final guardian
// their own silhouettes. Keep the imported bestiary keys and saves intact.
import { hashStr } from '../core/rng.js';

const identities = [
  'giant_rat wererat',
  'bat large_bat steel_bat iron_blight_bat nightwing_vampire moth stirge harpy greater_harpy great_roc griffon',
  'blind_cave_leech abyssal_leech_spine charnel_crawler tunnel_crawler core_parasite void_lamprey mountain_nerve burrow_wurm antlion sand_angler cave_crawler depth_crawler psychic_leech bramble_grub tunnel_wyrm',
  'abandoned_miner_ghoul rust_lung_miner the_first_miner foreman_kregg the_unburied foremans_enforcer tithe_collector decayed_shambler the_last_of_the_party',
  'lich shadow_lich entombed_scholar the_unburied_king the_eyeless_lich_god malachar_the_undying the_tomb_sovereign vampire_lord the_count_of_shadows azure_savant dark_wizard alchemist mirror_adept pilgrim_king the_laughing_ascendant',
  'ghost wraith ash_wraith null_wraith resonance_wraith void_wraith_lord void_stalker void_stalker_prime whispering_shade aeridorian_echo spectre revenant shadow_dancer veiled_stalker nachtmahr nightmare hollow_pilgrim hollow_snatcher the_hooded_figure darek_shadow_bound elara_turned spire_seraph the_lurking_shadow dread_sigil',
  'dark_knight death_knight spectral_knight skull_knight crypt_warden the_ashen_knight_lord wandering_blademaster dullahan dark_rider soldier bandit bandit_captain snow_bandit trade_road_highwayman',
  'bone_amalgam ossified_terror ossuary_golem whispering_skull_swarm bone_colossus marrow_hound bone_devil',
  'iron_sentinel ignited_sentinel bellows_construct anvil_golem aeridorian_sentinel iron_golem iron_colossus iron_giant clockwork_guard the_last_engine the_last_engine_unbound the_living_forge brass_plated_hound',
  'crystal_golem resonance_golem resonance_warden crystalline_abomination core_guardian crystelle core_warped_behemoth',
  'wisp mold_wisp ice_wisp forge_fire_wisp shadow_wisp corpse_lantern cinder_mote mote_swarm ember_bloat needle_sprite air_elemental',
  'pit_viper sea_snake sea_serpent wind_serpent forest_adder snap_eel basilisk naga lamia medusa gorgon gorgon_queen ruin_gorgon',
  'minotaur behemoth great_behemoth king_behemoth ancient_behemoth',
  'hydra cave_hydra chimera chimera_beast ruin_chimera echo_of_the_twin_maw',
  'mimic ore_mimic burial_mimic whispering_urn',
  'the_mountain_heart',
];
const tile = new Map(identities.flatMap((names, i) => names.split(' ').map(key => [key, i])));

// Creatures filed under one family that look like another in the first atlas.
const likenesses = {
  beast: 'gnoll gnoll_pup gnoll_hunter werewolf snipper',
  insect: 'giant_centipede drider web_tender emissary_of_the_web_queen leg_eater rust_monster whisperwood_crayfish',
  horror: 'deep_spawn deepwater_sovereign kraken gloom_ray subterranean_prowler deep_stalker the_sealed_one gas_spore',
  demon: 'gargoyle homunculus apocalypse',
  giant: 'bugbear troglodyte blind_ravager orc_centurion hill_gigas',
  ooze: 'mud_element',
  dragon: 'tarrasque lizardman lizardfolk thorn_lizard elder_raptor crag_raptor',
  undead: 'burrow_knave',
  elemental: 'echo_of_the_burning_heart vessel_husk furnace_wight',
};
const likeness = new Map(Object.entries(likenesses).flatMap(([family, names]) => names.split(' ').map(key => [key, family])));

export const pictured = () => [...tile.keys(), ...likeness.keys()];

export function creatureEffects(m, time) {
  const i = tile.get(m.key);
  const floating = i === 1 || i === 5 || i === 10 || i === 15;
  const lift = floating ? 0.12 + 0.028 * Math.sin(time * 3 + m.x + m.y) : 0;
  let glow;
  if (i === 15 || /fire|cinder|molten|ignited|smoldering/.test(m.key)) glow = 'warm';
  else if (i === 9 || i === 10 || i === 5 || m.key === 'crystal_dragon') glow = 'cool';
  return { lift, glow };
}

// Palette swaps replace the saturated parts of the sprite. Preserve dark
// outlines, white highlights, and the warm ivory of a dragon's horns.
const colors = [
  [/blue_dragon|storm_dragon|deepwater|gelatinous_cube|azure_|sea_s|snap_eel/, [0.10, 0.42, 1]],
  [/crystal_dragon|aeridor_wyrm|frost|ice_wisp|air_elemental|wind_serpent/, [0.25, 0.92, 1]],
  [/black_|shadow_|null_wraith/, [0.24, 0.19, 0.44]],
  [/void_|arcane_|dracolich|psychic_|abyssal_/, [0.67, 0.20, 1]],
  [/white_|silver_|ash_wraith|spire_seraph|tomb_sovereign/, [0.82, 0.9, 1]],
  [/green_|corpse_lantern|mold_wisp|lizard|raptor|tarrasque|alchemist/, [0.27, 0.92, 0.26]],
  [/gold_|brass_|hoard_mother|sovereign|mote_swarm|gorgon_queen|pilgrim_king/, [1, 0.73, 0.14]],
  [/copper_|bronze_|mud_/, [0.85, 0.43, 0.15]],
  [/blood_slime|fire_wisp|cinder_mote|molten_|crucible_|ember_|vampire_lord|count_of_shadows|nachtmahr/, [1, 0.20, 0.04]],
];
const palettes = new WeakMap();

function palette(tex, key, dragon) {
  const rgb = colors.find(([pattern]) => pattern.test(key))?.[1];
  if (!rgb) return tex;
  if (!palettes.has(tex)) palettes.set(tex, new Map());
  const cache = palettes.get(tex);
  if (!cache.has(rgb)) {
    const px = tex.px.map(c => {
      const r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
      if (!(c >>> 24) || (dragon && g >= r * 0.72)) return c;
      const shade = Math.min(r, g, b), chroma = Math.max(r, g, b) - shade;
      const channel = i => Math.round(shade + rgb[i] * chroma);
      return (c & 0xff000000) | channel(0) | channel(1) << 8 | channel(2) << 16;
    });
    cache.set(rgb, { w: tex.w, h: tex.h, px });
  }
  return cache.get(rgb);
}

export function monsterSprite(assets, manifest, key, family, attacking = false, variant = hashStr(key)) {
  // An imported pack has its own pictures for every family.
  const look = manifest.classic ? family : likeness.get(key) || family;
  const variants = manifest.monsterVariants[look] || manifest.monsterVariants.humanoid;
  const v = variants[variant % variants.length];
  const i = tile.get(key);
  const special = !manifest.classic && assets.art?.bestiary?.[i];
  const tex = special || v.sprite;
  if (!tex) return assets.t(attacking ? v.attack : v.front) || assets.t(v.front);
  // Pictures whose colour is their skin or their flame can change it.
  if (special ? [4, 5, 10, 11].includes(i) : look === 'dragon' || look === 'ooze') {
    return palette(tex, key, look === 'dragon');
  }
  return tex;
}
