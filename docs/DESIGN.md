# Design notes: Aethelgard below the ruins

## Canon first

The world is Kaiacord's Aethelgard as the `!rpg` defines it: Oakhaven at the Whisperwood edge,
Aeridor and its Resonance, the three-flame seal (flame, stone, silence), the Silent Ones and the four
gods, the Ironvein Deep under the Spine of the World. The original brief asked for "floating islands
built atop calcified bones", "the Ley-Bleed" and "the Blight"; none of those terms exist in Kaiacord,
so each is mapped onto something that does:

| Brief | In Aethelgard |
|---|---|
| Fallen golden age, cracked white spires | Aeridor. Its towers ("high towers, lights", the Echo of Aeridor event) lie toppled under the Aeridor Ruins: levels 1-3, **The Shattered Spires**, white marble veined with crystal. |
| A foundation of calcified bone | **The Bone Warrens** (Ironvein Deep 16-30): "catacombs carved before the mine. The dead did not stay placed." Oakhaven itself "was built on the bones of Aeridor." |
| Descent from marble to rotting scaffolding | Spires → Working Tunnels (timber) → Bone Warrens → Sunken Forge → Deep Dark → **Heart of the Mountain** (flesh, ribs, blight, a heartbeat in the stone). |
| The Blight | The Whisperwood blight that sours Oakhaven's soil, here grown into the mountain's heart; the *blight bloom* Ley feedback heals every monster on the floor. |
| Corrupted monstrosities, bosses | Kaiacord's bestiary as-is, per-band encounter tables, 77 named stair guardians, ruins bosses named the way `dungeon.py` names them ("Rotting Warden of the Deep"), and The Mountain Heart at the bottom. |
| The Ley-Bleed | Resonance bleeding out of Aeridor's fractured crystal network. See below. |

## The Ley-Bleed

Kaiacord establishes that Aeridor ran on **Resonance** channelled through crystalline networks,
that fragments still hum ("felt rather than heard"), that the crystals "have opinions" (Crystal
Resonance: "It pushed back. Not violently. Just: no."), and that magic "is always uncertain, always
slightly wrong" (Lore Bible, Appendix A). The Ley-Bleed makes that a rule:

- Every block carries a **Bleed value**: a base for the band (low in the tunnels, high in the heart)
  plus a falloff from each fractured crystal on the walls. The HUD shows it where the party stands:
  *Stable, Thrumming, Fractured, Hemorrhaging*. Brighter floor on the automap means stronger Bleed.
- Casting draws on it. A spell is **amplified** by up to 60%, and has a **feedback risk** of
  `bleed × (0.25 + 0.12 × spell power) × (1 − mitigation)`, capped at 85%.
- **Feedback** is weighted by local Bleed, so the worst outcomes only happen where the stone is
  hemorrhaging: *surge* (double effect), *backlash* (the caster is hurt), *fizzle*, *hemorrhage* (all
  mana halved), *silence*, *flare* (nearby foes blinded), *quake* (everyone nearby takes damage),
  *phase-slip* (the party is moved), *rupture* (the crystal cracks wider, permanently raising the
  Bleed), *echo* (an Aeridorian Echo takes shape), *blight bloom* (every monster on the floor heals),
  and *whisper* (a voice from Oakhaven: a line from Elara, the Hooded Figure or Caelindra).
- **Mitigation** follows the three words: *flame* (praying at the Shrine: Blessed, Attuned),
  *stone* (an Aeridor Shard absorbs the Bleed around the party), *silence* (the **Symbol of the
  Silent Ones**, learned from the Shrine's flame and altar exactly as in Kaiacord, halves the risk
  and can seal a cracked crystal for good).
- The spells are named for the pantheon and the class procs: Arcane Surge, Sylvara's Storm, Song of
  Silence, Arcane Nova, Death Touch, Thornax's Mending, Aerthis' Ward, Undead Bane, Blessing of the
  Silent Ones, Morvenna's Mercy, Spirit Wrath, Holy Smite, Harm Touch, Forest Fury, Tree Memory.

## Real time, from a turn-based source

Kaiacord resolves one exchange per command. Here each party slot has its own cooldown (heavier
weapon dice swing slower, DEX quickens them), and each monster its own attack and move timers by
tier. Kaiacord's numbers assume a level-15 party in the Spine and single exchanges, so three things
are eased for a party that levels on the way down, all in `src/game/monsters.js`:

- stats ramp from 0.5x at the surface to Kaiacord's 1.6x (difficulty 5) at the bottom, with its floor caps;
- tier damage dice reach full strength about 16 levels down;
- stair guardians keep Kaiacord's HP floor and Resonance Ward (5% per 15 floors, 25% at 75-77) but
  their DEF tops out at 22 instead of 29.

A held strike cycles through ready heroes against one target. Movement, death, loss of sight and
opening a panel cancel it. Once alerted, a stair guardian can return fire along a clear line of up to
three steps. The party can guard for 0.65 seconds once every four seconds to block one frontal hit.
Flanking attacks still land. Spell damage and healing gain one point per caster level after the first,
before Ley amplification and class healing bonuses.

Guardians and bosses open with a named attack. Other creatures use one on their second strike.
The monster commits to the party's square for at least 1.5 seconds. Returning early still leaves
the party in danger. Dodging or blocking exposes the attacker for 1.5 seconds, during which
weapons and damaging spells deal 25% more damage. The next attack takes 0.6 seconds longer to
recover, even on a hit. Two regular strikes separate named attacks.

| Attack | Effect |
| --- | --- |
| Crush | Deals 25% extra damage to one hero. |
| Breath | Rolls a hit against each hero in the facing rank or column at 60% power. |
| Venom | Poisons one hero for six seconds. Every two seconds the victim loses 2.5% of max HP rounded up, down to a minimum of 1 HP. |
| Life drain | Restores a third of the HP stolen from a hero, rounded up. |
| Wither | Halves a hero's attack bonus for five seconds. |
| Heartpulse | The Mountain Heart rolls against the entire party at 33% power. At half health or less it follows each pulse with just one regular strike before the next pulse. |

Creatures that shoot, cast or spit strike from up to three steps along a clear line once they are
awake, for 60% of a blow, and hold their ground while they can. A closed door or a corner stops them.

Difficulty changes only what the party suffers: blows and traps at 65% for a Wanderer and 140% for an
Ironclad, who also learns 20% faster. It can be changed at any time, and the dungeon stays the same.

Resting (R) advances time at four times normal speed while nothing hostile is near. Monsters still
take their usual steps, buffs run down, and an approaching threat interrupts camp immediately.
Blackout is Kaiacord's: lose 10% XP and 5% gold, wake at the Shrine.

## Levels

- **1-3, the Shattered Spires**: generated per game seed like `dungeon.py`: 9-12 rooms on a lattice,
  weighted room types (empty 18, monster 45, treasure 15, shrine 8, trap 14), a guaranteed shrine,
  one theme per dungeon from the Aeridor Ruins weights, a boss at the farthest room.
- **4-80, the Ironvein Deep 1-77**: Kaiacord's hand-made 24x24 floors, converted from their cell
  graph to a 49x49 block map. Linked cells of one room open into halls, stairs are carved into wall
  alcoves so they never cut a corridor, and floors 61-76 (which have no stairs cell in the data) get
  their way down at the farthest room.
- A seeded **feature pass** adds Dungeon Hack's furniture: a portcullis on a chokepoint of the route
  with its lever on the near side, a locked door further on with its key on the floor or carried by
  a monster on the near side, button-opened niches behind false walls, pressure-plate traps
  (Rogues and Rangers may spot and wedge them), chests, shrines (half of them sealed with the
  three-flame seal), Ley crystals, inscriptions and sconces, Kaiacord's 21 Lore Codex pages spread
  over the descent, and the Spine's own lore drops (shift logs, burial offerings, forge manifests).
- **The Resonance Lift** gets a door on Ironvein Deep 1, 5, 10 and so on, within a few steps of the
  arrival stairs, on a wall nothing else uses. Saves from before it gain one on loading.
- **Pits** come from their own random stream, so adding them moved nothing else. Only an empty corner
  of a hall qualifies, with open floor on the diagonal: a pit never lies on the way to anything. The
  party lands on the near side of the next floor's gate and locks.
- **A second descent** starts from a new seed once the Mountain Heart is dead. Floors begin at the
  strength of floor 45 and reach full depth at the bottom, with 20% more health and one more point of
  attack for each descent. Loot, the caravan and the notice board pay for that depth.
- `tests/levels.test.mjs` builds all 80 levels for several seeds and checks every lever is reachable
  before its gate, every key before its door, and the stairs (or the Mountain Heart) after both.

## Work and trade

The notice board draws each job from the campaign seed and a serial number, so reloading cannot
reroll it. Three different kinds are always posted: hunts by creature family, stair guardians, a depth
to reach, chests, crystals and hidden niches. Passing on one brings the next. Pay follows the deepest
floor the party had seen when the job went up.

The caravan's six crates are drawn from the seed and the deepest floor. They always fit somebody in the
party, two of them are the best tier the party could own at that depth, and one of those is a weapon.

## The score

`src/engine/music.js` holds nine scenes. Each is a line of settings: tempo, metre, mode, chords, who
plays the melody and how much of it stays silent. The game composes from that while it runs: a motif,
its answer, a contrast and a return, then a new motif. A second layer of drums and low strings fades in
when a creature can reach the party and grows heavier for a stair guardian. There are no recordings.

## Saves

A floor is rebuilt from its seed, then patched. Map bits are packed six to a character, a creature is
written as its differences from a fresh one, and the dead are left out, except a guardian, whose
absence opens the stairs. A campaign with all 80 floors explored takes about 0.4 million characters,
a third of what it was, so three parties fit in browser storage. Older saves still load.
