# Aethelgard Crawler

A first-person, grid-based, real-time dungeon crawler (a "blobber") set in **Aethelgard**, the world
of Kaiacord's `!rpg`. Four adventurers leave Oakhaven, go down through the toppled white spires of
Aeridor, and descend the 77 floors of the Ironvein Deep beneath the Spine of the World to the
rotting, blighted heart of the mountain.

![The Upper Galleries with a glowing Ley crystal and the party HUD](docs/screenshots/dungeon.webp)

[Title screen](docs/screenshots/title.webp) · [Oakhaven](docs/screenshots/town.webp) · [Crystal Dragon](docs/screenshots/guard.webp) · [Map](docs/screenshots/map.webp) · [Resonance Lift](docs/screenshots/lift.webp) · [Project review](docs/REVIEW.md)

- **Step movement and 90° turns**, with a short camera interpolation; every step is checked against
  the map array first, so walls, closed doors, portcullises and monsters block it.
- **Step-frustum renderer**: a software column caster that draws exactly 4 blocks deep and lets the
  rest fall into darkness. Floors and ceilings are perspective-cast, wall objects are composited
  onto the faces they belong to, doors slide, portcullises are see-through, and monsters, chests and
  items are depth-sorted billboards.
- **Real-time combat** on a cooldown per party slot (keys 1-4), Kaiacord's to-hit, damage, crit and
  proc rules, and monsters that hunt the party by breadth-first search and strike whichever rank faces them.
- **Click-to-interact**: a click is raycast into the grid to find the lever, wall button, keyholed
  door, pressure plate, shrine, crystal, inscription, chest or item under the cursor.
- **The Ley-Bleed** replaces ordinary magic: casting near fractured Aeridorian crystal is stronger
  and may feed back (surge, backlash, silence, quake, phase-slip, rupture, blight bloom, things
  answering the call). See [docs/DESIGN.md](docs/DESIGN.md).
- **Oakhaven** between descents: rest at the Stone Hearth, trade with Hemlock, pray at the Shrine
  (and learn the three-flame seal), brew at Maren's, take quests from Elara and the Watchtower,
  pick jobs off the notice board, buy salvage from the caravan, and ride the Resonance Lift down to
  every fifth floor reached, and back up again.
- **A score written while you play.** Each region has its own instruments, harmony and tempo. Drums
  come in when something can reach the party. Sounds come from their side and fade with distance.
- **Three difficulties**, a chronicle of the campaign, controller support, and a harder second
  descent with the same party once the Mountain Heart is dead.

## Play

### Windows x64

Run `release/Aethelgard-Crawler-Setup-0.2.0-x64.exe`. Setup installs for the current user,
adds the [helmet icon](docs/ART.md#launcher-icon) to the desktop and Start menu, and offers
to launch the game. The installer includes the game and its runtime for offline play. This
local build is unsigned, so Windows may ask you to confirm the publisher. Uninstalling through
Windows Settings leaves the saved parties in your profile.

The installer is a local build output. To build it from a checkout, use a recent Node.js
release with npm and run these commands from the project folder.

```sh
npm ci
npm run dist:win
```

The first build downloads Electron and the NSIS tools. The build includes only the original
art pack and writes to `release/`. It does not upload anything.

### Linux desktop

Click the **Aethelgard Crawler** helmet on the desktop or launch it from the Games menu.

```sh
./play.py             # open the game directly
./play.py --install   # add desktop and Games menu shortcuts for this user
```

The window uses the system Python 3, PyGObject, GTK 3 and WebKitGTK 4.1. On Arch the packages
are `python-gobject`, `gtk3`, `webkit2gtk-4.1` and `gst-plugins-good` for sound. All assets load
from this folder. No server is needed. The equivalent npm commands are `npm run desktop` and
`npm run install:desktop`. Reinstall the shortcuts if you move the folder.

### Desktop controls and saves

**F11** or **Alt+Enter** toggles fullscreen. Switching windows pauses the dungeon.
Closing the window or pressing **Ctrl+Q** saves the active party in town or in the dungeon.

**Continue** resumes the last party played. [Saved parties](docs/screenshots/parties.webp)
lists all three slots, including the original save in slot one. New parties and imports from
the title screen use an open slot first. When all three are full, choose which party to
replace and confirm. Each desktop app and browser keeps its own saves. To transfer a party,
choose **Menu → Export save file** in the old game, then **Import save** on the new title screen.

### Web version

Run this with Node 18+ and open the printed address in your browser.

```sh
npm start            # http://127.0.0.1:8137/
```

### Controls

| Key | Action |
|---|---|
| W / ↑, S / ↓ | step forward / back |
| A / D | strafe left / right |
| Q / E, ← / → | turn 90° |
| 1-4 | attack with party member 1-4 |
| Shift + 1-4 | recast that member's last spell |
| Space | use the displayed action or strike once. Hold Space or the Strike button to keep attacking the same enemy |
| F | guard against one attack from ahead. Press when the enemy timer turns red |
| H | open or close the shared field kit. Choose a supply with ← / → and a hero with 1–4 |
| L | listen for a direction toward the next lever, key, lock, guardian or stair |
| R | make or break camp. Time passes four times faster until healed or interrupted |
| T | walk to the waypoint pinned on the map. Any key, or a creature in sight, stops you |
| I / M / C / Esc | inventory, automap, codex, menu |

A controller works too: left stick moves, shoulders turn, **A** interacts or strikes, **B** guards,
**X** rests, **Y** opens the field kit, triggers cast and listen, **View** opens the map. In panels
the stick moves between buttons.

Choose **New party** and **Enter Oakhaven** to play with the suggested group. The shrine offers
a free blessing. Visit **The Aeridor Ruins** to descend. Open the map or another panel to pause
the dungeon. Hiding the tab also opens the pause menu.

A guard lasts 0.65 seconds and recovers in four seconds. An awakened guardian can fire a bolt down
a clear corridor up to three steps away. Block it while facing the guardian, or step behind cover.
Named attacks mark your square in red on the map. Move off that square until the blow lands or
block the attack. The attacker then takes 25% more damage for 1.5 seconds. An antidote stops
Venom, which otherwise drains health for six seconds and can leave a hero at 1 HP.
Archers, casters and things that spit can also strike from up to three steps away, for 60% of
a blow. The compass doubles as a Listen button. In the Codex, the Bestiary lets you search recorded enemies
by name, family, tier or attack.

The [field kit](docs/screenshots/kit.webp) pauses the dungeon and shows the supplies in
all four packs. It previews how much health or mana each hero would recover. The kit
button lights up when a hero is poisoned, falls to 30% health or lower, or needs reviving.

Press **M** or tap the minimap to pick a landmark or explored tile. A gold trail follows known
ground, avoiding locked doors, lowered gates and spotted traps. The arrow beside the directions
is relative to your facing. The map always points north. Each floor remembers one waypoint in
your save. Select the same destination again or press **Clear** to remove it. **Walk there**, or
**T** in the dungeon, follows the trail for you and stops when something comes into sight.

The [Resonance Lift](docs/screenshots/lift.webp) stands near the arrival stairs of Ironvein Deep 1, 5,
10 and every fifth floor after. It takes the party up to Oakhaven or to any stop already found, unless
an enemy is near. On about half the floors a corner of a hall has fallen in. Jumping into the **pit**
skips the floor's guardian and costs every hero some health, never the last point.

The **notice board** in the Town Square always holds three jobs. They count themselves while you
explore, and pay gold and experience when you are back. **The caravan** in Hemlock's store brings six
crates of better gear with every new deepest floor. **Outclassed gear** sells whatever would improve
nobody in one click.

An opened chest crumbles and leaves its loot on the floor in front of you.

Click a portrait to see that character's inventory or give them the held item. Select equipment to
compare its effect on each eligible hero and equip it directly. The replaced piece goes back into
the original pack slot. Right-click or double-click for quick use. Click a specific piece of loot
in the view to hold it. **Take all** distributes nearby loot into available packs and leaves
the excess on the floor. The game saves on stairs, in town and after every quiet minute. The menu exports and imports
save files. The title screen can also import saves. Demo URLs leave the browser save untouched.

## Build steps

The repository ships its data and original art already built. To rebuild:

```sh
npm run data      # python3 -I tools/import_kaiacord.py [../Kaiacord]   -> data/*.json
npm run assets    # python3 -I tools/gen_assets.py                      -> assets/generated/
npm run classic   # python3 -I tools/import_dhplus.py [../Dungeon Hack+] -> assets/imported/ (optional)
npm test          # node --test tests/
npm run test:desktop                # GTK launch, save and continue on a private Xvfb display
npm run descent -- 7 42            # simulate both seeds with normally rolled heroes
npm run descent -- --guard 7 42    # repeat with timed frontal blocks
npm run descent -- --difficulty=ironclad 7   # or wanderer
npm run descent -- --cycle=1 7     # win, then go down a second time with the same party
tools/shoot.sh out.png 'demo=1&L=20'   # headless screenshot of any level
```

The importers only read their source folders. Neither Kaiacord nor Dungeon Hack+ is needed at run time.

### Where things come from

| Source | What is used | How |
|---|---|---|
| Kaiacord `!rpg` (`utils/ttrpg`, `docs/ttrpg`) | 369 monsters, 453 items (weapons, armour, headgear, boots, accessories, consumables, gems, ingredients), loot tables, Hemlock's stock, alchemy, races, classes, advanced classes, titles, procs, XP curve, pantheon, NPCs and their dialogue, quests, the Lore Codex, rare variants, dungeon themes, the 77 Ironvein Deep floors and their stair guardians | `tools/import_kaiacord.py` parses the registries with `ast.literal_eval` (no Kaiacord code runs) into `data/*.json`; `data/SOURCE.json` records the commit and file hashes |
| Kaiacord rules | combat math (`combat_engine`), DEF soft cap, attack caps, Blackout, guardian scaling, Resonance Ward | ported to `src/game/combat.js`, `party.js`, `monsters.js` |
| Dungeon Hack+ | its decoded asset pool: wallset front panels, floor/ceiling backdrops, 74 monster sprites (front + attack frames), 184 portraits, 25 sound effects | `tools/import_dhplus.py` copies a curated set to `assets/imported/` (git-ignored) with a manifest; switch with **Art pack** in Settings |
| Dungeon Hack (via DH+'s notes) | the dungeon feature taxonomy: doors, door buttons, illusionary/false walls, stairs, wall buttons, levers, locks, pits/plates | the level feature pass in `src/game/levelgen.js` |

Dungeon Hack+ is a patcher for the 1993 DOS game, not an engine: it contains no movement,
inventory or cooldown code to lift. The engine here (grid, movement, renderer, combat loop,
inventory) is new, built to the structure the brief describes.

Some `!rpg` names come from other franchises (Final Fantasy, Magic: The Gathering, D&D product
identity, Dragonlance). This is a standalone game, so the importer renames 112 of them through
`tools/name_scrub.json` (for example Tonberry → Hollow Pilgrim, Cactuar → Needle Sprite, Beholder →
Gaze Tyrant, Phoenix Down → Phoenix Feather, gil → gold). Stats, tiers, descriptions and placement
are unchanged; edit the file and re-run `npm run data` to change any of them.

### Art packs

- **Original** (default, committed) uses the [painted scenes, creatures and textures](docs/ART.md)
  in `assets/art/` with procedural fallback textures and synthesized sound from
  `tools/gen_assets.py`. Cinzel is bundled locally under the [SIL Open Font License](assets/fonts/cinzel-OFL.txt).
- **Classic** (local only): Dungeon Hack / Eye of the Beholder / Menzoberranzan art decoded by
  Dungeon Hack+ from your own game copies. It is commercial game data: keep it out of anything you
  publish (it is git-ignored).

## Layout

```
index.html, src/main.js     boot, loop, input, view <-> game bridge
play.py                     Linux window, local resource loading and desktop launcher
windows/                    Electron window, NSIS installer and Windows icon resources
electron-builder.cjs        packaging rules and included assets
src/engine/                 grid.js (map array, collision, BFS), movement.js (step controller),
                            renderer.js (frustum renderer + click raycast), motes.js (dust and embers),
                            assets.js, bestiary.js (creature pictures), audio.js, music.js (the score)
src/game/                   game.js (rules, interaction), levelgen.js (layouts + feature pass),
                            party.js, combat.js, magic.js (spells + Ley-Bleed), monsters.js,
                            items.js, bounties.js (notice board), shop.js (caravan),
                            navigation.js (landmarks, routes), save.js, data.js
src/ui/                     hud.js (party grid, log), screens.js (overlays), town.js (Oakhaven),
                            map.js, settings.js, tips.js, gamepad.js
data/                       imported Kaiacord content (generated, committed)
assets/art/, assets/fonts/  illustrated textures, scenes, portraits, icons and display type
assets/generated/           procedural art and sound (generated, committed)
tools/                      importers, asset generator, painting and packing of the artwork, the trailer, static server, screenshots
tests/                      levels (all 80 solvable), game rules + autopilot, renderer
```
