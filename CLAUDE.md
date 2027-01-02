# CLAUDE.md: Aethelgard Crawler handoff notes

A dungeon crawler (HTML5 canvas and ES modules) set in Kaiacord's Aethelgard.
Use `./play.py` for the standalone Linux window or `npm start` for the web version.
Build the Windows x64 installer with `npm ci` and `npm run dist:win`. The output stays in `release/`.
Read `README.md` (what and how), then `docs/DESIGN.md` (lore mapping, Ley-Bleed, balance choices).

## Ground rules
* `../Kaiacord` and `../Dungeon Hack+` are **read-only sources**. Never write into them; the
  importers refuse a source inside this project and only read. Nothing at run time references them.
* `assets/imported/` is commercial game data (decoded by Dungeon Hack+ from the user's copies):
  git-ignored, local use only. Never commit or publish it.
* Verify with evidence: `npm test` (all 80 levels solvable for several seeds, rules,
  autopilot that plays floors through their puzzles, renderer raycast) and screenshots via
  `tools/shoot.sh OUT.png 'demo=1&L=20&px=..&py=..&pd=..&classic=1&ui=inv'`.
  Run `npm run test:desktop` for the GTK launch and save round trip in a temporary profile.
* Run Python with `python3 -I`. Data and generated assets are committed build products: regenerate
  them with the npm scripts, don't hand-edit `data/*.json`.

## Code map
* `play.py` hosts local resources on `aethelgard://game` in GTK 3 and WebKitGTK 4.1.
  `windows/main.cjs` hosts the same game in Electron. Keep the scheme, host, application ID
  and original slot-one key stable so earlier campaigns remain accessible.
* `src/engine/grid.js`: `Level` (tiles 0 open / 1 wall, `cells` map of features, `faces` map of wall
  objects, monsters, `seen`, `ley`). Directions 0 N, 1 E, 2 S, 3 W. A face key `x,y,d` is the side of
  solid block (x,y) facing d, i.e. seen from (x+DX[d], y+DY[d]). `passable()` is the collision check.
* `src/engine/movement.js`: `Mover` grid pose + animated camera (`cx, cy, ca`; angle 0 = north,
  forward = (sin a, -cos a)). Steps commit the grid pose immediately; the camera catches up.
* `src/engine/renderer.js`: software renderer into a Uint32 buffer + depth buffer (480 wide in the browser,
  as tall as the frame allows: `fitView()` in `src/main.js`). Eye sits
  `CAM_BACK` (0.4) behind the block centre with the horizon at 42% height so the party's own square
  is visible; `MAX_DIST` keeps the field at `VIEW_DEPTH` = 4 blocks. `pick()` is the click raycast
  (sprites, faces, doors/gates, stairs, floor) and must stay in sync with `render()`.
* `src/game/levelgen.js`: ruins generator, Spine cell-graph → block-map conversion, feature pass,
  `computeLey`. Deterministic per (seed, level) via `Rng(hash('aethelgard:seed:L'))`.
* `src/game/game.js`: all rules and interactions; emits `log`, `sfx`, `mode`, `ambient`, `save`, `hand`,
  `banner`, `shot`, `lift`.
  Use `g.rng` (seeded) for anything random in game logic; `Math.random` made the autopilot flaky once.
* `src/game/{party,combat,magic,monsters,items}.js`: Kaiacord-derived rules. `save.js`: levels are
  rebuilt from the seed then patched with saved tiles/cells/faces/monsters.
  `packMonster` writes only differences from a fresh `makeMonster`, so a new monster field needs a default there.
* `src/game/{bounties,shop}.js`: notice board and caravan, both derived from the seed (no rerolls by reloading).
* `src/engine/{audio,music,motes}.js`: buses and placement, the generated score, drifting particles.
* `src/ui/`: DOM UI (`hud.js` party grid + log, `screens.js` overlays, `town.js` Oakhaven, `settings.js`
  preferences shared by all parties, `tips.js` first-time hints, `gamepad.js`).
* `assets/art/`: illustrated sheets mapped by `src/engine/assets.js`, `src/engine/bestiary.js` and `src/ui/dom.js`. See `docs/ART.md`.
* `tools/paint.py` (prompts and painter, needs the graphics card), `tools/pack_art.py` (raw paintings → `assets/art/`). Never
  touch up a sheet by hand: change the prompt or the packer. Look: dark, dirty, painted; no outlines, no clean surfaces.
* `tools/trailer/`: films the game on its own clock. See its `README.md`; its output goes to `work/` (not in the repository).
* `tools/import_kaiacord.py` (+ `name_scrub.json`: renames franchise names; `FAMILY_RULES` /
  `FAMILY_OVERRIDES` pick each monster's sprite family), `tools/gen_assets.py`,
  `tools/import_dhplus.py` (theme → DH+ wallset/backdrop table, family → sprite lists, sfx map).

## Gotchas
* Monster `variant` is the sprite-choice hash; a rare variant is `rare`. Mixing them crashed rendering.
* Stairs blocks are impassable to monsters and BFS routes; the party "enters" them to change level.
* Gates/doors animate `open` toward `target`; logic checks `open < 1` for blocking.
* A new random feature in `levelgen.js` takes its own `Rng` (as `digPit` does). Drawing from the shared
  stream moves every feature after it and breaks saved floors.
* `depthOf(L, cycle)` is the strength of a floor: use it, not `L`, for anything that scales.
* Classic backdrops replace floor/ceiling casting; plates/pits are still cast over them.
* Balance knobs: `scaleFor`, `dmgScale`, guardian DEF in `monsters.js`; spell risk in `magic.js`.
  Run `npm run descent -- 7 42` or `npm run descent -- --guard 7 42` to exercise the campaign
  with ordinary rolled heroes. The route, limits and sample results are in `docs/REVIEW.md`.
