# Original artwork

Everything in `assets/art/` is original. The sixteen heroes on `heroes.webp` were made with OpenAI's image
generation tool (the prompt is below). Everything else is painted on this machine with FLUX.2 [klein] 4B
(Apache 2.0) by `tools/paint.py`, whose `PAINTINGS` table holds every prompt: the other portraits after one of the
heroes, so that they come from the same hand, the rest from words alone. `tools/pack_art.py` turns the raw
paintings into the game's sheets.

The look: a cold, filthy, lightless place. Stone is stained, wet and broken; nothing is clean, bright or outlined.
The renderer adds the light, so walls and floors are painted evenly lit and dark.

## Making a picture again

```sh
python tools/paint.py --list              # the names
python tools/paint.py beast_00 --seed=4   # paint one, or every name with that beginning
python3 -I tools/pack_art.py bestiary     # and put it in its sheet
```

`paint.py` needs torch, transformers and diffusers 0.37 or newer. It keeps the raw paintings in
`~/.cache/aethelgard-art/raw` (`PAINT_DIR`), together with the sheet of heroes, `heroes_sheet.png`.
`pack_art.py` needs NumPy, SciPy and Pillow.

Creatures, fittings and things are painted before a flat green or magenta screen, whichever their own colours stay
clear of, and cut off it; the soft edge and the shadow go with the screen. What only shines is painted in the dark.

## The sheets

Tiles are read in row order by `src/engine/assets.js`, `src/engine/bestiary.js` and `src/ui/dom.js`. Keep the order.

| File | Tiles | What |
|---|---|---|
| `masonry.webp` | 4 × 6 | four walls a theme (Aeridor, tunnels, bones, forge, deep, heart). The first two carry fittings, so they stay plain |
| `paving.webp` | 3 × 6 | two floors and the ceiling of each theme |
| `creatures.webp` | 4 × 4 | one creature a family, the chest closed and open, the torch and the crystal |
| `bestiary.webp` | 4 × 4 | recurring enemies and the Mountain Heart (`identities` in `bestiary.js`) |
| `wilds.webp` | 6 × 5 | thirty more kinds of enemy (`identities`, from the seventeenth) |
| `portals.webp` | 4 × 2 | the three doors, stairs up and down, portcullis, lift |
| `fittings.webp` | 4 × 3 | lever up and down, button, lock, inscription, seal shut, awake and spent, plate, pit |
| `treasures.webp` | 5 × 6 | what lies on the floor, in the packs and on the shelves (`ICONS` in `assets.js`, `itemLook` in `items.js`) |
| `heroes.webp`, `kin.webp` | 4 × 4, 4 × 2 | portraits: dwarves, humans, Silvani, Veiled; high elves, Glimmerkin |
| `folk.webp` | 4 × 2 | the people of Oakhaven (`FOLK` in `dom.js`) |
| `heroes_small.webp`, `kin_small.webp`, `folk_small.webp` | | the same faces for thumbnails |
| `scenes/` | | the title and the places of Oakhaven |
| `frame.webp`, `leather.webp`, `crest.webp` | | the interface: wrought iron (nine-slice, 128 px corners), its leather, the crest |

The walls of a theme have the same left and right edges, and its floors the same four edges, so any two may stand
side by side. `pack_art.py` cuts them together along the line where two paintings differ least, gives each theme its
own cast (`TINGE`) and sets how light its stone is (`WALL_LIGHT`).

The interface symbols in `src/ui/icons.js` are vector drawings. The procedural pack in `assets/generated/` is the
fallback, rebuilt with `npm run assets`. The bundled Cinzel variable font is distributed under the
[SIL Open Font License](../assets/fonts/cinzel-OFL.txt).

## Prompt of the heroes

```text
Use case: stylized-concept. A single square portrait atlas for an original Japanese dark fantasy dungeon
RPG. STRICTLY 4 columns across and 4 rows down = 16 perfectly equal SQUARE portraits. NO grid strokes,
margins, gutters, borders, lettering or ornament outside portraits. Every cell edge to edge. Character art
like a lavish 2009 Japanese console dungeon-crawler manual. Fine tapering sepia ink linework and elegant
semi-realistic anime faces, strong mature expressions, angular expressive eyes, beautifully designed hair in
fine strands, hand-painted layered watercolor and gouache, engraved antique silver and leather armor,
restrained jewel tones, luminous skin. Reminiscent of high-end Japanese fantasy novel covers. No pixel art,
no super-deformed, no 3D, no western comic. All against soft near-black warm umber backgrounds with pale
ivory halo brushwork behind each head; tight head and upper shoulder crops, heads almost fill their squares.
Dramatic three-quarter portraits with different angles and personalities. All are adults, each row male,
female, male, female.
Row 1: Four stout dwarves. Fierce veteran copper-bearded warrior with braided beard and a steel winged helm;
fierce dwarven shieldmaiden with auburn braided crown; old silver-bearded dwarf in a dark iron sallet; dark-
haired dwarven lady with heavy silver armor and freckles.
Row 2: Four humans. Black-haired scarred knight; brown-skinned female priestess with dark eyes, a white
veil, red ribbon and fine gilt tiara; dark-skinned ranger with short black curls and a stubbled jaw;
crimson-haired swordswoman.
Row 3: Four Silvani woodland elves with prominent long pointed ears. Proud male archer with ash-blond
layered hair and green mantle; elven woman with cinnamon hair and green headband; tanned male hunter with
loose dark locks; silver-haired elf maiden with leaf ornaments.
Row 4: Four mystical Veiled magi, muted lilac complexions and silver eyes against dark hoods. Stern hooded
man; beautiful enigmatic female mage with long lavender hair, black hood, ornate pewter circlet and a tiny
glowing blue forehead jewel; handsome young man with messy white hair and black collar; witch with dark blue
hair and silver filigree. No text. Check for exactly 4 rows of 4.
```

## Launcher icon

<img src="../assets/art/helmet.png" width="128" alt="A gold-trimmed steel greathelm with a luminous blue crystal">

The [transparent 512px helmet](../assets/art/helmet.png) is the Linux desktop and window icon.
The [Windows icon](../windows/helmet.ico) contains 16, 24, 32, 48, 64, 128 and 256px variants
for Explorer, the game executable, shortcuts and setup. The [setup sidebar](../windows/wizard.bmp)
uses the same helmet, centered on a dark background.

The built-in image generation tool used this prompt with transparency enabled.

```text
Create a single square desktop game launcher icon for Aethelgard Crawler, an original dark fantasy dungeon crawler. Hand-painted richly dimensional late-1990s PC RPG box-art quality, compact bold shapes readable down to 32 pixels. Straight-on heraldic composition. A monumental, menacing angular knight's greathelm in very dark navy blued steel, broad burnished antique gold brow ridge that sweeps upward like two short wings, deep shadowed T-shaped visor blazing icy turquoise from within. One large luminous elongated diamond-shaped cut cyan crystal mounted on the forehead in a thick gold setting. Strong highlights, dark recesses and crisp sculpted edges, unmistakable silhouette. No shoulders, no body. Helm fills almost all of the canvas, centered, entirely in frame with just 4% margin to each outer edge. Isolated object on truly transparent background. No text, no lettering, no frame, no scenery, no extra badges, no surrounding glow, no watermark. One single icon, no mockup, no icon sheet.
```
