# Aethelgard Crawler project review

## What changed

| Area | Finding | Change |
| --- | --- | --- |
| Desktop | Playing required a tab and a running local server. | The GTK window on Linux and the packaged Electron window on Windows load local files, support fullscreen, pause on focus loss and save an active party on close. Both have desktop shortcuts. |
| Campaigns | Starting another party could overwrite the only save. | Three [party slots](screenshots/parties.webp) retain the original save key, show progress and require confirmation before replacement. Each slot can be exported. |
| Recovery | Using medicine during combat meant searching individual backpacks. | The [field kit](screenshots/kit.webp) pools stock, previews recovery for each hero and spends a dose from its owner's pack. The HUD flags heroes at or below 30% health. |
| Dungeon surfaces | The same 64-pixel block repeated throughout each theme. Cast light never changed when a torch was used. | The game renders at 480×300. Each theme has multiple stable wall variants, matching doors and distinct ground materials. Nearby crystals, sconces and torches light the scene. |
| Picking | Rectangular sprite bounds swallowed clicks through transparent pixels. Every loot icon selected the last item in the stack. The keyhole existed in the data but was never drawn. | Picking tests sprite opacity, resolves the individual item and uses the active framebuffer size. Door decals travel with the panel. |
| Combat | A monster’s attack timer could expire before the party met it. Flank attacks were hard to locate. | Approaching enemies retain at least 0.7 seconds on their attack timer until adjacent. The HUD shows the target’s health, next attack, holds and threats from the sides or rear. |
| Exploration | The map was available only as a separate panel. Starting positions sometimes face an unmarked wall. | A north-up minimap shows explored ground. Listen gives the first direction on a route to a lever, key, lock, guardian or stair. It leaves the explored area unchanged. |
| Controls | Combat continued behind menus. Rerendering inventory slots on the first click could prevent double-click use. | Panels pause simulation. Inventory selection offers direct actions on touch and desktop. Space reads the same current action as the on-screen button. |
| Party and town | A new party could inherit exploration, items, shrine progress and queued moves. Town progress could be lost on a reload. | New games reset campaign state. Town interactions save progress and loading preserves fountain use. Demo runs skip browser saves. |
| Floor transitions | A queued move could exit to town, then try to update a missing level. A defeated party could be hit again in the same monster update. | Transitions clear the movement queue. The update loop stops when dungeon play ends. |
| Save files | Regenerated IDs could prevent the saved final boss from triggering victory. Cooldowns and local shard effects vanished on load. | The restored guardian supplies the live ID. Saves retain remaining cooldowns and shard effects. Imports build candidate floor state before replacing the current game. |
| Art and distribution | The optional imported pack depends on a separate local install. | The [original artwork](ART.md), font and procedural fallback pack ship locally. The optional pack remains ignored by Git. |
| Encounter variety | Monsters shared a basic swing and antidotes had no use against them. | Six named attacks now signal their target. Guarding or moving off the threatened square leaves an opening. The Bestiary explains each attack. |
| Combat controls | A long fight required repeated taps. Stationary guardians could be shot safely from an open corridor. | Holding Strike cycles ready heroes against the current enemy. Awakened guardians fire back along clear corridors. A timed Guard blocks one frontal attack and leaves the flanks exposed. |
| Magic and supplies | Spell rolls stayed flat as health pools grew. Empty casts and unnecessary healing wasted resources. | Damage and healing scale with caster level. The spellbook previews local power and explains unavailable actions. Full health or mana preserves the relevant item. |
| Equipment | Loot often went to a hero who could not use it. Some ranged weapons were classified as melee. | Inventory previews stat changes and swaps gear directly between party members. The recurve, throwing knife and Aethervane work from the back rank. Brewing, opening kits and claiming quest rewards check pack space. |
| Creature identity | Bats, mine workers, mimics and the final boss inherited generic silhouettes. | Sixteen more silhouettes, distinct dragon and ooze palettes, hovering spirits and local creature light make encounters easier to identify. The Bestiary displays the art and filters discoveries by name, family or tier. |
| Wayfinding | The full floor obscured small explored areas, and the map marked tiles beyond shut doors. | The map fits the explored area. Pick a discovered landmark or a tile to save a waypoint for that floor. The minimap and HUD show the route and update it after movement. |
| Way home | Leaving the deep meant climbing every stair or losing the whole party. | The Resonance Lift has a door on every fifth floor and runs both ways. Pits offer a quick and painful way down. |
| Goals and gold | Gold piled up with nothing to buy, and nothing to do but the next floor. | Three notice-board jobs at a time, a caravan of better gear at each new depth, one-click selling of outclassed gear, a chronicle, and a harder second descent. |
| Difficulty | One setting for everybody. | Wanderer, Adventurer and Ironclad change the damage the party takes, at any time. |
| Sound | No music. Every sound was equally loud and in the middle. | A generated score per region that follows danger, sounds placed by direction and distance, separate volumes, and a limiter. |
| Motion | Creatures stood still and vanished when killed. Dust and embers were missing. | Creatures breathe, recoil and crumble. Opened chests crumble too and leave their loot in front. Each region has its own drifting motes. |
| Mechanisms | Levers, buttons, shrines and portcullises were flat 64-pixel drawings. | Redrawn from height maps at 144 pixels, lit to match the illustrated walls. |
| View | Black bars above and below. Pale walls burned out beside a torch. Spider-women, bandits and mages were all goblins. | The view takes the shape of its frame. Highlights are compressed. Another 100 creatures have a picture that fits their name. |
| Comfort | Fixed text size and step speed, keyboard and pointer only. | Settings for both, tips the first time something appears, a walk-there button, and controller support. |
| Saves | A full campaign took 1.24 million characters. Quitting on a blackout or after the victory lost it. Hours could pass between saves. | A third of the size, saved on both occasions and after every quiet minute. Older saves load. |

## Verification

- `npm test` runs 87 tests. The level checks cover all 80 floors at three seeds. The faster puzzle tests use boosted characters. The separate campaign runs below use normally rolled heroes.
- The Windows x64 build passed installer and payload archive checks. The Windows executable and setup both embed seven helmet icon sizes. The extracted game archive was tested in Electron on Linux through creation, descent, closing and continuing. Native Windows installation and removal still need verification.
- `npm run test:desktop` uses Xvfb and a temporary profile to launch the GTK window, create a party, enter a dungeon, pause on focus loss, close and continue in a second process. The Games launcher, Ctrl+Q and file transfer were also checked separately.
- A Chromium playthrough covered party setup, town services, shrine blessings, descent, movement, pausing, spell selection, combat, inventory controls, save and continue, blackout recovery, restarting and switching art packs.
- Additional checks covered filling all three slots, canceling a replacement, continuing a different campaign and treating another hero with an antidote and a bandage. The field kit and saved parties were checked at widths from 320 to 1920 pixels.
- With the optional pack unavailable, the title, town, dungeon, creation screen and inventory were checked for horizontal overflow at 320×568, 390×844, 768×1024, 1024×768, 1280×720 and 1920×1080.
- A separate run serialized and restored one campaign containing all 80 generated floors. A direction was available from each starting position in four sampled seeds.
- Additional Chromium checks exercised held keyboard and pointer strikes, release over loot, touch controls, shield timing, gear comparisons, cross-party equipment swaps, Bestiary search and fallback with the new sprite sheet unavailable.
- Map checks covered pin placement by touch, selecting and clearing landmarks, updating the route after a step, large-floor zoom and the six viewport sizes listed above. Unit tests cover routes around traps, saving separate waypoints, closed doors and different mechanisms sharing the same wall.

## Campaign playthroughs

Run these from the project root. Set `VERBOSE=1` for a line per floor.

```sh
npm run descent -- 1 7 11 42 99 1234
npm run descent -- --guard 1 7 11 42 99 1234
```

`tools/descent.mjs` rolls the suggested party once per seed. It follows Listen, fights at close
range, takes useful loot along the route, equips higher-tier gear, spends stat points, advances
classes, uses medicines and makes camp. After a blackout it uses the town fountain and takes the
deepest available lift. It skips shopping, spellcasting, rerolls and elective side trips.
Both runs make decisions every 0.2 seconds. The second run also attempts Guard in the last 0.45
seconds of a frontal attack whenever the cooldown allows.

All twelve runs defeated the Mountain Heart with four level-15 heroes. Times are rounded simulated
minutes including movement, combat and resting. Fallen heroes can be revived, so one hero may count
several times. A blackout means the whole party fell.

| Seed | Minutes | Fallen | Blackouts | Minutes with Guard | Fallen with Guard | Blackouts with Guard |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 78 | 14 | 0 | 73 | 0 | 0 |
| 7 | 90 | 26 | 0 | 81 | 0 | 0 |
| 11 | 70 | 14 | 0 | 69 | 1 | 0 |
| 42 | 74 | 7 | 0 | 70 | 0 | 0 |
| 99 | 81 | 32 | 3 | 71 | 4 | 0 |
| 1234 | 73 | 10 | 0 | 68 | 0 | 0 |

The initial runs spent 16–21 minutes waiting for camp recovery. With four times normal simulation
speed at camp, that fell to 4–6 minutes without Guard and 3 with Guard. Pursuit and buff timers
accelerate with healing. Deterministic timing and direct access to the next turn along the route
give the simulation a substantial advantage. Blocking also changes the sequence of combat rolls
and loot. These figures are useful for comparing builds, with human difficulty still an open question.

The same party on other settings, without Guard:

| Setting | Seed 1: fallen, blackouts | Seed 7: fallen, blackouts |
| --- | ---: | ---: |
| Wanderer | 2, 0 | 0, 0 |
| Ironclad | 23, 0 | 91, 16 |
| Second descent after a victory | 27, 0 | 95, 18 |

## Scope and remaining limits

The four-block view, seeded layouts, XP thresholds and weapon hit rolls are intact. Guard,
guardian return fire, charged attacks, spell growth and faster camp time change combat and pacing.
Browser checks used Chromium with emulated viewport sizes. Mobile hardware,
Safari and Firefox remain unverified.

The original art includes 28 creature designs for 369 species, so many still share a silhouette.
The score was checked by rendering every scene offline and measuring its loudness and peaks, not by ear.
Controller support follows the standard mapping and was tested without a physical controller.
Local light is an approximation with directional falloff, so closely spaced rooms can share a little
light. Export a file from the menu to retain more than three campaigns.
Waypoint paths ignore moving enemies. They can lead to a known obstacle, but avoid crossing it.

## Reproduce the views

Run `npm start`, then open the [title](http://127.0.0.1:8137/), [town](http://127.0.0.1:8137/?demo=1)
or [Upper Galleries](http://127.0.0.1:8137/?demo=1&L=1&seed=7). In the galleries press L, walk
forward twice and press Space to open the door. For other wall sets, change L to 4, 20, 36, 52 or 72.
For the [map view](screenshots/map.webp), walk two more steps after the door opens,
press M and select **Stairs up**.

For the [Guard screenshot](screenshots/guard.webp), open the
[Crystal Dragon encounter](http://127.0.0.1:8137/?demo=1&seed=7&L=36&px=37&py=10&pd=0)
and press F when the timer turns red. This demo puts a starting party directly in front of a
late-game guardian and leaves the browser save untouched.
