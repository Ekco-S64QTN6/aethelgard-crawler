# Original artwork

The built-in OpenAI image generation tool produced ten original game illustrations and a launcher icon.
The illustrations are stored as WebP in `assets/art/`. The creature, bestiary and treasure sheets use transparency.
The renderer reads individual tiles in row order in `src/engine/assets.js`. The portrait view in
`src/ui/dom.js` maps saved race and portrait numbers onto the two portrait sheets.
Keep the sheet dimensions and order when replacing the artwork. The procedural pack can be
rebuilt independently with `npm run assets`.

The crest in `assets/art/crest.svg` and interface symbols in `src/ui/icons.js` are vector drawings.
The bundled Cinzel variable font is distributed under the [SIL Open Font License](../assets/fonts/cinzel-OFL.txt).

## [aeridor.webp](../assets/art/aeridor.webp)

```text
A single ultra wide 16:9 landscape pixel art illustration, an original high-end dark fantasy RPG title
screen background, edge to edge with NO typography or UI at all. Hand-pixeled 1990s 32-bit VGA adventure
art, exquisite crisp deliberate little clusters of visible square pixels, high contrast silhouettes, rich
subtle dithering. The left 42% is subdued very dark indigo-black negative space, shadowed ruined wall and
a few hanging vines in silhouette, to receive a menu later. All the grand action is in the RIGHT 60
percent: towering ruined white-grey gothic spires of an ancient citadel built into a vast mountainside
chasm, a colossal ornate arched dungeon entrance with a mystical luminous turquoise diamond crystal
keystone and massive chained torch braziers with warm orange fire flanking the dark entry. The gate is at
x=74%, y=46%. Four small distinct cloaked adventurers seen from behind silhouetted on a broken flagstone
causeway at bottom center-right carrying a flaming torch, sword, bow and staff facing the arch in the
distance, a vivid crimson cloak on their leader. Wet stone steps lead the eye toward the gate. Jagged deep
turquoise crystal shards glow in the right foreground, tumbling ruins, atmospheric mist, sparks, broken
chains, shafts of blue moonlight raking the stone from high above. Enormous sense of scale and mystery.
Deep midnight navy, desaturated mineral blue, cyan-teal and contrasting golden amber fires. No lettering,
no border, no watermark, no icons, no HUD, no modern objects, not a photograph.
```

## [oakhaven.webp](../assets/art/oakhaven.webp)

```text
Original pixel art of Oakhaven, a medieval mountain village in a dark fantasy RPG at blue hour, landscape
panorama wide aspect ratio 3:1. Highly crafted hand-pixeled 1990s 32-bit fantasy adventure game background
with visible square pixel clusters and rich dithering. Panoramic view from street level on a muddy
cobblestone market square with a dark timber inn, medieval houses, a shrine and a watchtower, welcoming
amber torchlit windows, pennants and old gnarled oak, scattered townspeople in cloaks, arched stone
footbridge across a stream; beyond, misty layered pine forest and the distant luminous ruined white spires
in front of enormous jagged dark mountains under a fading apricot sunset. Keep interest across the central
horizontal band, strong readable shapes, deep midnight indigo shadows, blue teal distance, gold lights
reflected in the puddles. Pure illustration from edge to edge. No text, no frames, no interface, no
watermark.
```

## [heroes.webp](../assets/art/heroes.webp)

```text
A square borderless tightly packed atlas sprite sheet of exactly 16 different square character portraits
for a classic dark fantasy dungeon crawler, STRICT REGULAR 4 COLUMN by 4 ROW grid, equal square tiles each
25 percent wide and tall. NO GAPS or margins or borders of any kind, NO text. Beautiful richly shaded hand
drawn vintage 32-bit pixel art RPG character mugshots with crisp chunky square pixel clusters, muted jewel
colors, warm firelight left, cool blue rim light. Each head fills the square centered, close-up from
shoulders up, gazing toward viewer, expressive detailed faces, steel, leather and medieval fabrics,
consistent dark navy backgrounds. Four columns alternate mature male, female, male, female in each row,
varied skin tones. Row 1: four dwarves with braided red or grey beards for men and armored dwarven women
with braided hair, engraved iron helmets. Row 2: four humans, a grizzled knight, a brown-skinned woman
cleric in an ivory hood with a little gold diadem, a dark skinned ranger, a red haired heroine. Row 3:
four woodland elves with pointed ears wearing forest green hoods or leaves, auburn blonde or silver hair.
Row 4: four mysterious shadow mages in dark blue-violet hoods with glowing cyan eyes and silver circlets,
dusky blue grey skin. Exactly 4 by 4 grid. No cropping into adjacent cells, no words, no labels, no
outlines between tiles.
```

## [masonry.webp](../assets/art/masonry.webp)

```text
Original square game texture atlas, 4 columns by 4 rows of SIXTEEN equally sized square texture tiles
aligned perfectly, edge to edge with no border, no margins, no text or labels. Every tile is a square.
This is a production pixel art asset sheet for a first person dungeon game. Orthographic textures only,
flat front elevation perfectly straight on, no perspective or scenes, NO floor visible under the walls.
Hand-pixeled extremely richly detailed 1990s fantasy RPG art, high quality 128x128 pixel textures with
crisp chiseled highlights, small intentional shapes and pixel clusters, deep crevices, atmospheric cool
shaded edges, NO blur. Bright medium values so lighting can be added in the game. Worn materials. Each
tile fills its quadrant, no empty gaps. Strict grid in reading order:
Row 1, four matching pale cool blue-gray ancient high elven marble ashlar wall textures, each about 6
courses of staggered broad beveled blocks, trimmed by carved bands top and bottom. 1 plain chipped blocks,
2 blocks with some hairline cracks and a little moss, 3 same blocks with fluted column and gold capital, 4
same blocks with a decorated stone filled blind pointed arch relief, thin gold accents. No
openings.
Row 2: 1 and 2 rough dark grey stone mine walls supported by weathered brown heavy timber posts and
crossbeams with iron studs (two variations); 3 and 4 ancient bone catacomb stone block walls with tiers of
inset niches filled with human skulls and old bones (two variations).
Row 3: 1 and 2 infernal forge walls made of thick riveted dark iron plates with a few thin ember orange
hot fissures (two variations); 3 and 4 deep purple slate cavern walls of fractured rock with slim amethyst
crystal veins (two variations).
Row 4: 1 and 2 dark crimson blighted root walls with curved ivory ribs and rotting wood supports (two
variations); 3 a closed majestic blue-grey stone double door ornate with aged gilt metal and a central
gold filigree diamond beneath a carved stone arch within a square grey stone wall; 4 a closed heavy oak
medieval door iron braces beneath a stone arch set in a square stone wall. No knobs, no keyholes. Each
door fills its tile from the top to the bottom edge. Absolutely no writing or
separators.
```

## [paving.webp](../assets/art/paving.webp)

```text
Original video game pixel art texture atlas. Wide landscape image, aspect ratio exactly 3:2. A precise 3
columns by 2 rows grid of SIX square texture tiles without borders or gaps, no text, no margins, no
annotations. All six tiles are top-down seamless floor patterns for a fantasy dungeon crawler,
orthographic view, flat lighting, no walls or perspective. Beautiful detailed crisp hand-painted 1990s
32-bit pixel art with noticeable square pixel clusters, medium brightness, fine highlights on the edges of
worn flagstones and deep shadow in the cracks, moody dark fantasy color scheme. Tileable materials fill
each square to the very edge. Top left: ancient cold slate blue-gray marble paving stones, a mix of large
and medium rectangular flagstones with some mossy edges and fine cracks, thin dark mortar, scattered
little chips. Top middle: dark blue grey carved gothic stone ceiling tiles, coffered, tarnished brass
trim. Top right: worn brown dirt floor with some pebbles and old oak boards in a mineshaft. Bottom left:
catacomb floor, dusty grey-tan broken flagstones and a few scattered old ivory bones. Bottom middle:
riveted dark cast iron plate floor with a few very thin glowing orange seams. Bottom right: cracked wet
dark violet cavern stone floor with sharp highlights and small chips of amethyst. No vignette, no objects,
no logos.
```

## [creatures.webp](../assets/art/creatures.webp)

```text
A professional sprite sheet of 16 totally separate transparent pixel art cutouts in a perfectly regular 4
columns 4 rows grid on a square canvas. True TRANSPARENT BACKGROUND including space between sprites, no
shadows, no lines or labels. Original 1990s 32-bit dark fantasy dungeon crawler game assets: chunky
hand-placed square pixels, beautiful crisp highlights with dark shaded outlines and strong contrast,
detailed readable silhouettes. Each sprite fits inside its own exactly equal square tile with transparent
padding, centered. Entire bodies from head to feet, front facing looking aggressively right at viewer,
feet planted. No overlap whatsoever.
Row 1 in order: 1 medieval skeletal fighter sword with chainmail, 2 bulky blocky stone golem with glowing
amber runes, 3 savage grey dire wolf with exposed fangs, 4 emerald green
ooze.
Row 2: 1 crimson drake with folded wings, 2 fiery elemental of molten magma, 3 muscular crimson demon with
horns and claws, 4 giant black spider with red eyes.
Row 3: 1 monstrous carnivorous plant of twisting vines and teeth, 2 purple tentacled shadow horror with
many eyes, 3 pale hulking troll with heavy club, 4 green-skinned goblin raider with medieval leather
armor, red hood and curved blade.
Row 4 objects: 1 a closed wooden treasure chest with gold fittings, 2 same open EMPTY treasure chest, 3
medieval flaming torch in a dark iron wall bracket with golden orange fire, 4 a radiant cluster of jagged
bright cyan crystals. Transparent background throughout. No characters in fourth row. No UI, no lettering,
no frame, no ground.
```

## [kin.webp](../assets/art/kin.webp)

```text
A landscape 2:1 ratio portrait sheet of 8 different square character portraits for a classic dark fantasy
dungeon crawler, STRICT REGULAR 4 COLUMN by 2 ROW grid, all exactly equal square tiles. NO GAPS or margins
or borders of any kind, NO text. Beautiful richly shaded hand drawn vintage 32-bit pixel art RPG character
mugshots with crisp chunky square pixel clusters, muted jewel colors, warm firelight left, cool blue rim
light. Each head fills the square centered, close-up from shoulders up, gazing toward viewer, expressive
detailed faces, steel, leather and medieval fabrics, consistent dark navy backgrounds. Four columns
alternate mature male, female, male, female in each row. First row: four regal high elves with pale skin,
long silver or blonde hair with prominent pointed ears, gold circlets, sapphire robes or silver armor.
Second row: four Glimmerkin, a small fantasy people with expressive eyes, pointed ears, golden tan skin
and wild red or gold hair, fantastical rogue's leather outfits and colorful silk scarves, one has brass
goggles on their forehead. Exactly 4 columns by 2 rows, total 8 squares. No cropping into adjacent cells,
no words, no labels, no outlines between tiles.
```

## [thresholds.webp](../assets/art/thresholds.webp)

```text
Original video game pixel art texture atlas. Wide landscape image, aspect ratio exactly 3:2. A precise 3
columns by 2 rows grid of SIX square texture tiles without borders or gaps, no text, no margins, no
annotations. Beautiful detailed crisp hand-painted 1990s 32-bit pixel art with noticeable square pixel
clusters, medium brightness, fine highlights on the edges of worn flagstones and deep shadow in the
cracks, moody dark fantasy color scheme. Materials fill each square to the very edge. Reading order, top
row: 1) Stairs UP. Front stone wall straight on. A vaulted arch doorway in a square of blue-grey stone
bricks. Inside, a flight of light grey stone stairs going UP towards a bright pale bluish light at the
top, steps filling the door. 2) Stairs DOWN. A similar arch in grey stone framing a passage DESCENDING
down stone steps into darkness below, a pair of small orange torches lighting an underground passage,
darkness at the bottom. 3) A closed massive medieval double door of blackened riveted iron with decorative
gilded fittings and iron bands in a heavy round stone archway. The top row arches each fill a square tile
edge to edge, entrances touch the bottom edge. Bottom row: 1) a tileable ceiling texture made of brown
aged rough hewn timber beams and wooden planks with iron fittings in a mineshaft, 2) a tileable floor
texture top down, rotting wood scaffolding with twisting dark crimson roots growing between the planks, 3)
a tileable vault ceiling texture of repeating ribbed ancient gothic sandstone with small skull carvings
for catacombs. The three bottom row textures are flat, straight on, orthographic, no perspective, no
walls. No vignette, no lettering, no logos.
```

## [treasures.webp](../assets/art/treasures.webp)

```text
Landscape 5:4 aspect ratio transparent pixel art inventory icon sheet with exactly 20 individual icons on
a precise 5 COLUMN by 4 ROW grid. Each icon centered in its own square cell with generous TRANSPARENT
PADDING around it, clear gaps between the icons. No frames, no grid lines. Professional 32-bit vintage
fantasy RPG inventory pixel art with crisp chunky pixels, vibrant hues, golden or silver trim, bright
readable highlights and a fine dark outline on each. No writing, no lettering. Each icon fills about 75%
of a tile. EXACT order:
Row 1: steel sword, curved wooden bow with arrow, wizard staff with cyan crystal on top, steel
breastplate, silver knight helmet.
Row 2: leather boots, golden ruby ring, round corked potion filled with red liquid, round corked blue
potion, ornate golden elixir bottle.
Row 3: green healing herbs, a radiant cut purple amethyst, large ornate gold key, old rolled parchment,
glowing teal crystal shard.
Row 4: lit wooden torch, stack of gold coins, brown leather travel satchel, small roll of linen bandage,
iron mace.
Clean transparent background, 5 tiles across and four down, 20 separate items
total.
```

## [bestiary.webp](../assets/art/bestiary.webp)

This second creature sheet contains sixteen silhouettes. Tile selection and palette changes for individual monsters live in `src/engine/bestiary.js`. The in-game Codex and dungeon use the same sprite lookup. The second sheet has uneven rows, so `src/engine/assets.js` uses the measured row boundaries for the 1254-pixel image. The built-in image generator used the following prompt with transparency enabled.

```text
Create a professional game production SPRITE ATLAS for a first-person fantasy RPG. One square transparent PNG with exactly sixteen completely separate cutout monster sprites arranged in an exact mathematical 4 column by 4 row grid of equal square cells. Each creature is centered precisely at the middle of its square with at least 8% clear padding all around. Isolated, complete full body, from crown to boots, standing in threatening frontal idle pose looking directly at viewer. No overlap, no shadows on floor, no scenery, no labels, no text and no grid lines. Genuine alpha TRANSPARENT BACKGROUND everywhere between them.
Art style: original moody 1990s 32-bit dark fantasy pixel art, handsome and menacing. Chunky visible hand placed crisp square pixels like a high quality 96 by 96 game sprite per character, deep ink outlines, strong shadow clusters, vivid jewel colors, sparkling highlights, beautiful readable silhouettes against dark dungeons. Not smooth or vector.
Row 1 left to right: (1) snarling brown giant tunnel rat with pink ears and incisors, (2) purple vampire bat flying straight at viewer with wings raised, (3) pale curved segmented cave worm with a huge round toothed mouth, (4) crouching iron-helmeted undead mine foreman in ragged brown leather with pickaxe and lit carbide headlamp.
Row 2: (1) skeletal lich with golden crown, black purple robes, magical staff, (2) pale spectral wraith in floating ragged cyan translucent hooded cloak with ghostly claws, (3) imposing black steel death knight in full plate with greatsword, glowing orange eyes and scarlet cape, (4) aberration made of interlocking ivory bones and many skulls with four wicked bone arms.
Row 3: (1) broad heavy riveted brass iron automaton with glowing round furnace belly, (2) angular golem made of glittering luminous aqua quartz crystal shards, (3) luminous hovering orb of blue spiritual fire with a face, (4) large viper striking pose with coiled emerald scaly body and two fangs.
Row 4: (1) muscular black horned minotaur with massive axe, (2) green three-headed serpentine hydra with three angry faces, (3) treasure chest mimic monster crouching on tiny clawed limbs with a huge fanged mouth, (4) the majestic final boss, an immense floating luminous crimson faceted heart-shaped gemstone held in broken black mountain rock claws, surrounded by a spiked black stone crown and gold metal rings.
Use exactly FOUR equal rows, with four sprites per row and absolutely no contact between any sprites.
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
