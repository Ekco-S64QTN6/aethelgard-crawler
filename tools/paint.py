#!/usr/bin/env python3
"""Paint the game's artwork on this machine with FLUX.2 [klein] 4B (Apache 2.0).

    python tools/paint.py [names or beginnings of names ...]     paint those (all that are missing without names)
    python tools/paint.py --list

Every picture is one entry in PAINTINGS: what it shows, its shape, and the plain screen it is cut out from.
The raw paintings go to PAINT_DIR (default ~/.cache/aethelgard-art/raw), one PNG each. tools/pack_art.py makes
the sheets in assets/art/ from them. Needs torch, transformers, diffusers 0.37 or newer and 10 GB of free memory.
The prompts are read first, then the reader makes room for the painter. With less than 10 GB of graphics
memory free (another program's model in it, say) each is fed through the card a layer at a time: 3 GB will do.
"""
import gc
import os
import sys
import time
import zlib
from pathlib import Path

RAW = Path(os.environ.get("PAINT_DIR", Path.home() / ".cache/aethelgard-art/raw"))
MODEL = "black-forest-labs/FLUX.2-klein-4B"

OILS = ("Naturalistic dark fantasy oil painting by an old master, thousands of fine dry brush strokes, gritty matte weathered surfaces, sombre muted earth colours, "
        "heavy dark shadows, small dull highlights, {}. Not smooth, not glossy, not a cartoon, no outline, no white edge. ")
PAINT = ("Dark fantasy oil painting, sombre matte painting for a Japanese dungeon crawler, heavy chiaroscuro, thick blacks, "
         "desaturated umber, slate and bone, one warm source of fire light, drifting smoke, no outlines. No text, no lettering, no frame. ")
# Cut-outs stand before a coloured screen: a shadow that falls on it keeps its colour and goes with it. What shines stands in the dark.
CUT = " Whole, uncropped with a clear margin, alone in front of a perfectly uniform flat {} screen that fills the rest of the picture. No text, no signature."
GREEN, MAGENTA = "pure chroma key green", "pure chroma key magenta"
DARK = " Whole, uncropped with a clear margin, alone in total darkness, pure black background. No text."
STILL = PAINT.replace("one warm source of fire light, drifting smoke", "cold dim light")
WALL = ("Flat orthographic photo texture of a dungeon wall, seen exactly straight on, filling the whole frame edge to edge, even dim light, "
        "no perspective, no floor, no ceiling, no objects in front. Realistic ancient weathered surface painted in grim detail, rough, "
        "filthy, damp, black mould and soot in the deep joints, mineral stains running down, chipped and broken edges, desaturated and dark. ")
FLOOR = ("Flat top-down orthographic photo texture of a dungeon floor, seen from directly above, filling the whole frame edge to edge, "
         "even dim light, no perspective, no walls, no objects standing on it. Realistic ancient worn surface painted in grim detail, uneven, filthy, "
         "wet patches, grit and black dirt in the deep joints, chipped edges, desaturated and dark. ")
CEIL = FLOOR.replace("dungeon floor, seen from directly above", "dungeon ceiling, seen from directly below").replace("no walls, no objects standing on it", "no walls")
FACE = ("Repaint this portrait as another person. Keep the picture's manner exactly: aged sepia-toned gouache on rough brown paper, dim warm light, "
        "dull muted colours, deep umber shadows, fine dense hair strands, grave beautiful realistic face seen slightly from below, looking away to the right, "
        "and the same extreme close-up crop: the head fills the whole picture and the hair runs out of it at the top and the sides. "
        "Background almost black brown with a faint mottled tan haze, no circle, no white, no bright disc. Not a comic, no clean ink lines, no bright colours. The person is now ")

on = lambda back: CUT.format(back) if back else DARK
creature = lambda what, back=GREEN: (OILS.format("real anatomy, gaunt or misshapen, never a bodybuilder, grim and frightening") + "The subject: " + what
                                     + " The whole body visible down to the ground, well inside the picture, empty space on every side, in violent motion toward the viewer, low viewpoint." + on(back), 1024, 1024)
thing = lambda what, back=GREEN: (OILS.format("ancient, worn and dirty") + "One single object: " + what + on(back), 768, 768)
fitting = lambda what, back=GREEN: (OILS.format("ancient, worn and dirty") + "One single object, seen exactly straight on, flat front view, centred: " + what + on(back), 1024, 1024)
flat = lambda what, back=GREEN: (OILS.format("ancient, worn and dirty") + "Seen from directly above, flat, no perspective: " + what + on(back), 1024, 1024)
wall = lambda what: (WALL + what, 1024, 1024)
floor = lambda what: (FLOOR + what, 1024, 1024)
ceiling = lambda what: (CEIL + what, 1024, 1024)
scene = lambda what, w=1600, h=896, light=PAINT: (light + what, w, h)
face = lambda what: (FACE + what, 768, 768)

PAINTINGS = {
    # portraits that the first sheet does not hold (tools/pack_art.py)
    "face_elf_0": face("a stern high elf lord with long straight white hair, long pointed ears, a thin gold circlet, deep sapphire robe under silver plate."),
    "face_elf_1": face("a wise high elf seeress, a woman with pale blonde hair in an elaborate braided crown, long pointed ears, gold filigree circlet with a sapphire, dark blue robe."),
    "face_elf_2": face("a confident young high elf prince, a man with honey blond hair tied back, long pointed ears, gold circlet, engraved silver gorget and blue mantle."),
    "face_elf_3": face("a haughty high elf knight, a woman with silver hair in a severe knot, long pointed ears, gold circlet, ornate silver plate armour."),
    "face_glimmerkin_0": face("a jaunty halfling-like thief, a small man with wild curly copper hair, large bright eyes, short pointed ears, freckles, a brown leather hood pushed back and a mustard silk scarf."),
    "face_glimmerkin_1": face("a halfling-like tinkerer, a small dark-skinned woman with a mass of blonde curls, large eyes, short pointed ears, battered brass goggles pushed up on her forehead, oil-stained leather."),
    "face_glimmerkin_2": face("an old halfling-like rogue, a small weathered man with pepper grey hair and a long moustache, large sly eyes, short pointed ears, patched leather coat and a dark red scarf."),
    "face_glimmerkin_3": face("a cheeky halfling-like scout, a small woman with a short scarlet bob, large eyes, short pointed ears, a small scar on her chin, studded leather collar and a green scarf."),
    "folk_elara": face("a village elder, an old woman with a lined knowing face, long grey hair half hidden under a heavy grey-green hood, a carved wooden pendant."),
    "folk_hemlock": face("a grumpy old shopkeeper, a thin bald man with a hooked nose, bushy grey brows and small round spectacles, a stained apron over a dark waistcoat."),
    "folk_barkeep": face("an innkeeper, a sturdy woman in her forties with auburn hair tied in a loose bun, tired kind eyes, rolled linen sleeves and a leather apron."),
    "folk_hooded_figure": face("a stranger whose face is almost lost in the black shadow of a deep hood, only a pale mouth and chin and a faint glint of eyes, a tarnished clasp at the throat."),
    "folk_guard": face("a watchtower guard, a tired middle-aged man with stubble and a broken nose in a dented kettle helmet and a mail coif, a dull red cloak."),
    "folk_maren": face("a herbalist nun, a gaunt woman in her fifties in a dark wimple and veil, sharp pale eyes, sprigs of dried herbs pinned at her collar."),
    "folk_bard": face("a wandering singer, a young half-elven woman with long black hair, slightly pointed ears, a melancholy look, a feather in a worn velvet cap, the neck of a lute behind her shoulder."),

    # creatures: one a family ...
    "family_undead": creature("a skeletal soldier in rotted mail and a rusty kettle helm, a torn dark red cloak, a notched rusted longsword raised high, jaw wide open."),
    "family_construct": creature("a massive golem roughly stacked from cracked weathered masonry blocks and rubble, a crude blank stone head without a face, worn dull gold runes cut into its chest, moss, dust and roots, one huge arm reaching out. Stone blocks, no muscles."),
    "family_beast": creature("a huge gaunt grey dire wolf, matted ash-grey fur, scars, yellow eyes, bared wet fangs."),
    "family_ooze": creature("a low wide heaving puddle-like mound of thick translucent yellow-green acid slime, like a huge jellyfish on the ground, a few human bones, a skull and a rusted helmet drowned deep inside it, slime dripping. Only slime: no body, no arms, no legs.", MAGENTA),
    "family_dragon": creature("an ancient dark carmine dragon, a huge four-legged reptile crouching low like a lizard, scarred scales, a long serpentine neck reaching forward, ivory horns, jaws open, torn wings arched above its back, a long tail. An animal, not a humanoid."),
    "family_elemental": creature("a fire elemental, a tall leaning column of molten lava, broken black crust and roaring dark orange flame with two long burning arms and a hollow burning face, no legs, pooling on the ground."),
    "family_demon": creature("a gaunt horned demon, starved flayed dark red hide stretched over ribs, long thin arms, black curling horns, long claws, goat legs, smoke between its teeth."),
    "family_insect": creature("a monstrous black cave spider, bristling hair, eight long legs, many small dull red eyes, dripping mandibles."),
    "family_plant": creature("a man-eating plant: a huge rotten flower maw lined with thorn teeth and dripping sap on a knot of thick writhing thorny vines, roots for feet. A plant only, no person, no hands.", MAGENTA),
    "family_horror": creature("an eldritch horror, a low sprawling heap of glistening dark violet tentacles like a beached deep sea creature, a lipless mouth of needles and several small dull yellow eyes in the middle. No arms, no legs, not a humanoid."),
    "family_giant": creature("a grotesque pale hill giant, bald, scarred sagging skin, small cruel eyes, hides and chains, swinging a tree trunk club studded with iron."),
    "family_humanoid": creature("a wiry goblin bandit with dark grey-green skin, long torn ears, a dark red hood, patched leather, a curved rusty blade.", MAGENTA),
    "chest": fitting("a closed old wooden treasure chest of black oak with tarnished brass straps and a big lock, seen from the front and slightly above."),
    "chest_open": fitting("an open old wooden treasure chest of black oak with tarnished brass straps, lid thrown back, empty and dark inside, seen from the front and slightly above."),

    # ... and those with a face of their own
    "beast_00": creature("a monstrous giant sewer rat on all fours, mangy matted brown fur, scabs, long yellow incisors bared, naked segmented tail."),
    "beast_01": creature("a huge vampire bat in flight straight at the viewer, wings fully spread, torn leathery membranes, wet fangs, pig-like snout, claws."),
    "beast_02": creature("a colossal pale earthworm-like leech rearing up from its coils and facing the viewer, wet segmented skin. Its front end is nothing but a wide open circular lamprey mouth, a round hole with many rings of small teeth. No eyes, no snout, no jaws, no legs, no arms."),
    "beast_03": creature("the walking corpse of a miner, rotten grey face, ragged leather coat, dented iron helmet with a small oil lamp burning on its brow, swinging a long-handled rusted pickaxe with two curved points."),
    "beast_04": creature("a skeletal lich king in tattered black and purple robes, a tall tarnished gold crown, a gnarled staff in one bony hand, the other clawing forward."),
    "beast_05": creature("a wraith floating in the air, a hooded shroud of ragged pale blue-grey gauze, empty and black inside the hood but for two cold points of light, two long skeletal hands reaching out of the sleeves, the shroud thinning into trailing mist below. No legs, no feet, no ground."),
    "beast_06": creature("a death knight in full angular blackened steel plate armour with a horned closed great helm, dim orange embers behind the visor, a torn dark red cape, both hands on a huge notched greatsword."),
    "beast_07": creature("an abomination of human bones, a spider-like heap of ribs and many skulls with four long arms ending in bone blades."),
    "beast_08": creature("a hulking iron automaton, riveted rust-eaten plates and tarnished brass, a faceless iron mask, a round furnace grate glowing orange in its belly, huge hammer fists."),
    "beast_09": creature("a hulking heap of jagged dark aqua quartz crystals, a crude walking shape made entirely of long faceted shards and black rock splinters with no face, two heavy arms of crystal spikes, a cold light deep inside. All crystal, no muscles, no skin.", MAGENTA),
    "beast_10": creature("a will-o'-the-wisp: only a ball of cold blue ghost fire floating in the air, in the middle of the flames a faint agonised face, long ragged tongues of blue flame trailing behind it. No body, no arms, no legs.", None),
    "beast_11": creature("a giant viper coiled and striking, dull emerald and black scales, hood spread, mouth wide open with two long wet fangs.", MAGENTA),
    "beast_12": creature("a minotaur, a massive black-furred bull-headed brute with broken horns, scarred muscle, a ring in the nose, raising a great double-headed axe."),
    "beast_13": creature("a hydra, a huge four-legged reptile low on the ground like a crocodile, heavy green-black scaled body, three long serpentine necks reaching forward, each with a snarling head. An animal, not a humanoid.", MAGENTA),
    "beast_14": creature("a mimic: an old brass-bound wooden treasure chest seen from the front, its half open lid lined with crooked fangs, wet red flesh and a long purple tongue inside, standing on four short clawed feet. Only a chest, no body, no arms."),
    "beast_15": (OILS.format("grim and frightening") + "The heart of a mountain: a colossal dark crimson crystal shaped like an anatomical human heart, lit from within, gripped by black basalt claws "
                 "and crowned with spikes of black stone and broken gold rings, floating, glowing blood red and orange in its veins." + on(GREEN), 1024, 1024),

    # ... in the order of the `identities` in src/engine/bestiary.js, all thirty from here
    "wild_00": creature("a predator made of living darkness, a lean long-clawed shape of torn black smoke and ragged shadow, a row of pale teeth and two dim violet eyes, smoke trailing from its back."),
    "wild_01": creature("the translucent ghost of a long dead elven sorcerer, hollow eyes, long floating hair and robes of pale teal light, one hand raised with a broken ring of runes, dissolving into mist below the waist.", None),
    "wild_02": creature("a bloated floating fungal sphere, leathery mould-grey skin stretched over pale gas, weeping pores, a ragged slit like a mouth, hanging root threads."),
    "wild_03": creature("a tall pale hairless cave predator on long crooked limbs, no eyes at all, the whole face a split mouth full of needle teeth, translucent skin over dark veins."),
    "wild_04": creature("a gaunt tall being in rotted dark robes with a swollen veined eyeless skull like a bare brain, a small lipless vertical mouth, very long many-jointed fingers reaching out."),
    "wild_05": creature("a floating shapeless round clump of old grey tree-bark-like hide, no body, no limbs, grown all over with dozens of unequal staring bloodshot eyes, long ragged strips and roots hanging below it."),
    "wild_06": creature("an enormous armoured cave centipede rearing up, black chitin plates crusted with slag, countless hooked legs, huge mandibles."),
    "wild_07": creature("a hulking cave troll, hunched, arms to the ground, warty dark skin grown over with fungus and moss, tusks, small sunken eyes.", MAGENTA),
    "wild_08": creature("an ancient giant warrior, long matted grey beard, dented bronze scale armour and furs, a huge stone hammer in both hands, furious."),
    "wild_09": creature("a hulking machine fused with flesh, standing on two thick iron legs, rusted pistons, gears and iron plates grown through raw red muscle and sinew, a broken iron mask for a face, one arm a hooked crane."),
    "wild_10": creature("a starved ghoul crawling on all fours, grey rotten skin over bones, long broken nails, black eye sockets, jaw hanging open."),
    "wild_11": creature("an ancient dead warrior king from a barrow, a dried skull face with cold pale flames in the eyes, corroded bronze scale armour, a crested helmet, a long straight sword drawn back."),
    "wild_12": creature("a burnt dead miner, a figure of cracked black charcoal in the stiff scorched rags of a long coat and hood, glowing ember fissures, ash falling off it, arms outstretched."),
    "wild_13": creature("a feral hound put together from mismatched old bones, a long cracked skull, no flesh, sinew and grave dirt holding it together."),
    "wild_14": creature("a mechanical hound of riveted tarnished brass plates and iron joints, a furnace glow behind its teeth, steam from its neck."),
    "wild_15": creature("a dense swarm of a dozen cracked old skulls flying close together like a flock, trailing sickly pale green fire, jaws open. Only skulls, no body, no person.", MAGENTA),
    "wild_16": creature("the dried corpse of a scholar in heavy rotted robes with torn pages pinned to them, standing, an open black book floating before one hand, the other hand casting."),
    "wild_17": creature("a massive scarred cave bear reared up on its hind legs, matted dark fur, torn ear, roaring."),
    "wild_18": creature("a manticore, a huge mangy lion with the bearded face of a mad old man, tattered bat wings and a segmented scorpion tail arched over its back."),
    "wild_19": creature("a huge dead tree that walks on its roots, black split bark, a hollow screaming face in the trunk, bare branches like claws, something red inside the cracks."),
    "wild_20": creature("an old swamp hag, hunched, long wet grey hair, grey-green skin, rags hung with small bones, long nails, a crooked staff.", MAGENTA),
    "wild_21": creature("a colossal carrion bird stooping out of the air, both wings fully inside the picture, half folded, tattered black feathers, bare scarred vulture head, hooked beak open, talons stretched forward."),
    "wild_22": creature("a gigantic bull-like behemoth covered in overlapping iron-grey scales, curved horns, steam from its nostrils, head lowered to charge."),
    "wild_23": creature("a tall knot of hundreds of writhing rusted iron chains rearing up like a nest of snakes, meat hooks and razor links at their ends, a dark hollow in the middle with one dull red glow. Only chains, no person, no face."),
    "wild_24": creature("an undead black horse, torn hide over ribs, a mane and hooves of dark orange fire, mad white eyes, rearing."),
    "wild_25": creature("a crouching gargoyle of cracked weathered grey stone, horned, broken stone wings, fanged, claws on the ledge of its own plinth."),
    "wild_26": creature("an orc officer, heavy scarred grey-brown brute with tusks, battered black iron plate and a crested helmet, a jagged heavy axe."),
    "wild_27": creature("an ancient vampire lord, hairless corpse-white face, sunken red eyes, fangs, a high collared black cloak spread wide like wings, long nails."),
    "wild_28": creature("a human cutthroat, scarred unshaven man with a cloth over his mouth, patched leather and mail, a short sword and a long knife."),
    "wild_29": creature("a lizard warrior, a heavy crocodile-like head, dark mottled scales, bone ornaments, a barbed spear.", MAGENTA),

    # walls: the first two of each theme also carry fittings (levers, torches), so they stay plain
    "wall_aeridor_0": wall("Large pale grey marble ashlar blocks of a ruined elven palace, now stained black and ochre, cracked, moss in the joints."),
    "wall_aeridor_1": wall("Large grey marble ashlar blocks, badly cracked, pieces broken away to rough rubble, black damp spreading from above, dead ivy roots."),
    "wall_aeridor_2": wall("Grey marble ashlar with one broken fluted pilaster in the middle, its capital defaced, tarnished gold leaf flaking off, black water stains."),
    "wall_aeridor_3": wall("Grey marble ashlar with a shallow blind gothic arch carved in the middle holding a worn relief of a faceless hooded saint, cracked, soot and candle grease."),
    "wall_tunnels_0": wall("Rough hewn dark mine rock shored with two heavy rotting timber posts and a crossbeam, rusted iron brackets, wet stone."),
    "wall_tunnels_1": wall("Rough hewn dark mine rock with pick marks, a split and sagging timber prop, seeping water, pale fungus."),
    "wall_tunnels_2": wall("Rough hewn mine rock shored with rotten planks nailed across a collapse, rubble showing between them, a rusted chain hanging down."),
    "wall_tunnels_3": wall("Rough hewn mine rock with a thin vein of dull ore, claw-like pick scars, hanging roots and cobwebs, rotten timber at the sides."),
    "wall_bones_0": wall("Crude sandstone catacomb blocks with two rows of burial niches packed with brown skulls and long bones, dust and cobwebs."),
    "wall_bones_1": wall("Crude sandstone catacomb wall built of stacked brown skulls and thigh bones set in crumbling mortar between two stone courses."),
    "wall_bones_2": wall("Crude sandstone catacomb wall with a cracked upright coffin slab bearing a worn skeletal relief, wax drips, dark stains."),
    "wall_bones_3": wall("Crude sandstone catacomb wall with a shrouded mummified corpse lying in a long burial niche, cobwebs, crumbled bones."),
    "wall_forge_0": wall("Riveted black iron plates, heavy rust, scale and soot, buckled seams, grease running from the rivets."),
    "wall_forge_1": wall("Riveted black iron plates, rusted through in places, a few thin seams with a dull ember glow behind them, soot."),
    "wall_forge_2": wall("Black iron plates with thick corroded pipes and a big valve wheel, rust stains, soot, oily grime."),
    "wall_forge_3": wall("Black iron plates around a barred furnace grating with banked embers glowing deep inside, soot fans above it."),
    "wall_deep_0": wall("Fractured wet black-violet slate of a natural cavern, sharp ledges, thin veins of dull amethyst, slime."),
    "wall_deep_1": wall("Fractured wet black slate of a natural cavern, dripping flowstone, pale blind fungus, a few small dark amethyst crystals."),
    "wall_deep_2": wall("Fractured black slate of a natural cavern raked by enormous claw marks, wet, a cluster of dull amethyst crystals in a cleft."),
    "wall_deep_3": wall("Fractured black slate of a natural cavern with half-buried primordial carvings of eyes and tentacles worn almost smooth, wet, slimy."),
    "wall_heart_0": wall("Dark crimson blighted roots and sinew grown thickly over black rock, wet, veined, with a few dull brown bone splinters."),
    "wall_heart_1": wall("Black rock strangled by dark red fleshy roots and membranes, rotting timber shards, glistening slime."),
    "wall_heart_2": wall("A living wall of dark raw muscle and grey sinew, a row of huge pale grey-brown rib bones running from top to bottom, black veins, wet and glistening."),
    "wall_heart_3": wall("A thick tangle of dark red fleshy roots grown over black rock from edge to edge, and in the middle, almost swallowed by the roots, a brown human skull in a dented miner's helmet and one bony hand."),

    "floor_aeridor_0": floor("Worn slate and grey marble flagstones of mixed sizes, cracked, black dirt and moss in the joints, puddle stains."),
    "floor_aeridor_1": floor("Worn grey marble flagstones, several broken to rubble and grit, scattered chips, dark old stains, moss."),
    "floor_tunnels_0": floor("Trampled black mud and gravel with half-sunk rotten planks, pebbles, wet ruts."),
    "floor_tunnels_1": floor("Wet broken mine rock, mud and gravel, splinters of timber, a few rusty nails."),
    "floor_bones_0": floor("Dusty cracked brown flagstones with scattered fragments of old bone, grave dirt."),
    "floor_bones_1": floor("Grave dirt and crumbled flagstones thick with old brown bones and a few skull fragments trodden flat."),
    "floor_forge_0": floor("Riveted black iron floor plates, rust, scale and ash, scuffed bare along the middle, oil stains."),
    "floor_forge_1": floor("Black iron floor grating and plates, rust and ash, a faint dull ember glow far below the bars."),
    "floor_deep_0": floor("Cracked wet black-violet cavern stone, shallow puddles, slime, chips of dull amethyst."),
    "floor_deep_1": floor("Wet black cavern stone with ripples of flowstone, pale fungus, gravel."),
    "floor_heart_0": floor("Rotting planks sinking into dark red fleshy roots, slime, black earth."),
    "floor_heart_1": floor("Black earth overgrown with dark red veins and roots, yellowed bone splinters, wet."),
    "ceil_aeridor": ceiling("Coffered dark grey carved stone, soot-black, cracked, cobwebs in the corners, flaking tarnished gilt."),
    "ceil_tunnels": ceiling("Heavy rotten timber beams and planks holding back black rock, cobwebs, roots hanging through."),
    "ceil_bones": ceiling("A flat even surface of crude sandstone slabs from edge to edge, soot, cobwebs, hanging roots, a few bones set in the mortar. Flat, no vault, no side walls."),
    "ceil_forge": ceiling("Black iron plates and girders thick with soot, rust and dripping condensation."),
    "ceil_deep": ceiling("Jagged wet black cavern rock with the stubs of stalactites."),
    "ceil_heart": ceiling("Black rock webbed with dark red veins and hanging membranes, wet."),

    # doorways fill a whole wall
    "door_aeridor": (WALL + "A closed double door of tarnished bronze and dark stone with a carved diamond in the middle, deep inside a cracked grey marble arch that fills the frame, its foot at the bottom edge, verdigris, grime.", 1024, 1024),
    "door_wood": (WALL + "A closed heavy oak door of rotten black planks with rusted iron straps and studs in a crude low stone arch that fills the frame, its foot at the bottom edge, scratches, damp.", 1024, 1024),
    "door_iron": (WALL + "A closed massive double door of riveted rust-eaten black iron with a heavy crossbar in a soot-black stone arch that fills the frame, its foot at the bottom edge.", 1024, 1024),
    "stairs_down": (PAINT + "Seen exactly straight on: a wide broken stone archway that fills the whole frame, and inside it worn stone steps going steeply down into total darkness, one guttering torch far below, cobwebs. Grey damp masonry around the arch.", 1024, 1024),
    "stairs_up": (STILL + "Seen exactly straight on: a wide broken stone archway that fills the whole frame, and inside it worn stone steps climbing up towards faint cold blue daylight, drifting dust, dead leaves. No fire. Grey damp masonry around the arch.", 1024, 1024),
    "portcullis": fitting("a heavy portcullis, a square lattice of thick rusted black iron bars with rivets at every crossing and a row of spikes along the bottom, filling the picture from side to side and top to bottom, the green screen visible through the openings."),
    "lift": fitting("a tall arched lift gate, an ornate cage door of tarnished bronze bars with a spiral boss in the middle, in a narrow cracked stone arch with a small dark turquoise crystal at its crown, total darkness behind the bars."),

    # fittings on a wall or a floor
    "lever": fitting("a wall lever: a rusted iron plate with a slot and bolts, and a long iron handle with a worn wooden grip pointing straight up."),
    "button": fitting("a small square block of dark carved stone set in a rusted iron frame, a round worn bronze boss with a spiral in its middle."),
    "keyhole": fitting("a tall narrow lock plate of tarnished engraved bronze with one large black keyhole in the middle, scratched, verdigris."),
    "inscription": fitting("a cracked slab of dark stone covered with rows of worn unreadable angular runes, chipped corners, candle grease along the top."),
    "seal": fitting("a round stone seal carved with a deep spiral, ringed with worn runes, on a narrow stone ledge with three melted unlit candles."),
    "sconce": fitting("a wall torch in a wrought iron sconce with a back plate, a ragged orange flame, smoke, straight upright."),
    "crystal": fitting("a wall bracket of tarnished antique brass holding a cluster of tall turquoise quartz crystals that shine brightly from within with cold blue-green light, almost white at their cores.", MAGENTA),
    "plate": flat("a square pressure plate of dark worn stone in a narrow recessed groove, a faint carved triangle in its middle, chipped edges, dirt."),
    "pit": flat("a ragged round hole broken through old flagstones, jagged broken stone rim, a bottomless pure black shaft."),

    # what lies on the floor and in the packs
    "item_weapon": thing("A notched old steel longsword with a worn leather grip, diagonal."),
    "item_bow": thing("A short sturdy recurved bow of dark horn and wood strapped across a wide leather quiver full of thick black-fletched arrows, diagonal."),
    "item_staff": thing("A gnarled black wizard's staff with a dull turquoise crystal bound in its head with wire, diagonal.", MAGENTA),
    "item_armor": thing("A dented steel breastplate with engraved borders and leather straps, rust in the grooves."),
    "item_head": thing("A dented steel great helm with a narrow slit and a cross of tarnished brass."),
    "item_boots": thing("A pair of worn tall leather boots with iron buckles."),
    "item_accessory": thing("A heavy tarnished gold ring set with a dark red garnet, standing upright, large."),
    "item_potion": thing("A round corked glass flask of dark blood-red liquid, wax seal, a cord round its neck."),
    "item_ether": thing("A tall narrow corked glass phial of deep blue liquid, wax seal, faintly glowing."),
    "item_elixir": thing("An ornate little bottle of cut glass and tarnished gold holding amber liquid, a stopper shaped like a flame."),
    "item_herb": thing("A tied bundle of dried green and brown healing herbs.", MAGENTA),
    "item_gem": thing("A large cut dark purple amethyst, faceted, chipped."),
    "item_key": thing("A large old ornate iron and brass key, diagonal."),
    "item_page": thing("A torn rolled sheet of old parchment with faded brown writing too small to read, a broken wax seal."),
    "item_shard": thing("A single long jagged shard of dark turquoise crystal, lit from within.", MAGENTA),
    "item_torch": thing("A single straight wooden torch, its head wrapped in pitch-soaked cloth and burning with a ragged orange flame, upright."),
    "item_coin": thing("A small heap of worn old gold coins."),
    "item_bag": thing("A patched brown leather satchel with an iron buckle."),
    "item_bandage": thing("A roll of stained linen bandage."),
    "item_mace": thing("A flanged iron mace with a leather-wrapped haft, diagonal."),
    "item_axe": thing("A bearded old iron battle axe with a nicked blade on a dark ash haft, diagonal."),
    "item_dagger": thing("A short slim old dagger with a dark horn grip and a small crossguard, diagonal."),
    "item_greatsword": thing("A huge broad two-handed sword with a long leather-wrapped grip and a wide crossguard, notched dark steel, diagonal."),
    "item_spear": thing("The upper half of an old war spear, a long leaf-shaped iron head bound to a dark wooden shaft with leather, diagonal."),
    "item_wand": thing("A short slender wand of pale carved bone with a small dull turquoise stone at its tip, diagonal.", MAGENTA),
    "item_orb": thing("A heavy dark glass orb with a faint turquoise mist inside, held in a claw of tarnished silver.", MAGENTA),
    "item_robe": thing("A folded heavy old wizard's robe of dark indigo wool with worn silver embroidery along its hem."),
    "item_hood": thing("An empty old leather hood with a ragged shoulder cape, no head in it, darkness inside."),
    "item_crown": thing("A thin old circlet of tarnished silver thorns set with one dark garnet."),
    "item_amulet": thing("An old tarnished silver amulet on a broken chain, a dull violet stone in its middle."),

    # places
    "scene_title": scene("In the right third a solemn elven knight, a woman with long silver hair torn sideways by the wind, a thorned silver circlet with a small red stone, engraved tarnished plate and a tattered oxblood cloak, looking down to the left. Behind her in the middle an impossible ruined gothic city of thin broken white spires sinks into a black mountain chasm, crows, tiny torches on a causeway far below, a pale parchment sky with torn smoke. The whole left half is almost black, an empty shadowed ruined wall with dead briar.", 1792, 1008),
    "scene_square": scene("The market square of a poor mountain village at dusk after rain, crooked half-timbered houses, a few lit windows, muddy cobbles, a gnarled dead oak, an old well, a few cloaked villagers far off; high above the roofs the broken white spires of a dead city on a black mountain, low cloud."),
    "scene_hearth": scene("The inside of an old low-beamed tavern at night, a great stone fireplace with a real fire, worn tables, tankards, candle stubs, smoke under the rafters, one hooded stranger alone in the darkest corner. Empty dark space in the lower middle."),
    "scene_store": scene("The inside of a cramped old general store at night, lit only by three small hanging oil lanterns, shelves to the ceiling crowded with jars, rope, rusty swords, shields and bundles of dried herbs, a bare scarred wooden counter in front, deep brown shadows. No open fire.", light=STILL),
    "scene_shrine": scene("The inside of a small ancient stone shrine, a plain altar with three flames before three faceless hooded stone statues, hundreds of melted candles, a shaft of cold light from a narrow window, incense smoke."),
    "scene_hut": scene("The inside of a herbalist's hut at night, a bubbling iron cauldron over embers, glass retorts and phials, bundles of drying plants and animal skulls hanging from the beams, a worn table with a mortar and an open book."),
    "scene_elara": scene("The inside of an old wise woman's cottage at night, tall shelves of scrolls and books, an empty carved armchair beside a small stone fireplace with a low fire in its grate, a table with old maps and a single candle, rain on a small window, a faint turquoise crystal shard in a half-open wooden box.", light=STILL),
    "scene_tower": scene("The top of an old wooden watchtower at night in mist, a brazier burning, a horn and a spear leaning on the rail, and beyond the rail an endless black pine forest and the silhouette of broken spires."),
    "scene_descend": scene("A colossal ruined gothic gate in the side of a black mountain, broken white marble, faceless statues, two burning braziers, wide cracked steps leading up to an open doorway of complete darkness, fog, crows."),

    # the interface
    "ui_leather": (FLOOR.split(".")[0] + ". Very dark, almost black aged leather, fine scuffs and creases, faint warm brown, uniform, no seams, no stitches, no objects.", 1024, 1024),
    "ui_corner": fitting("the top left corner piece of an ornate picture frame in black wrought iron: a thick L-shaped bar along the top edge and the left edge of the image, with "
                         "thorned scrolls and a small tarnished silver rose at the corner, hammered metal. The rest of the picture is the empty green screen."),
    "ui_bar": fitting("a long straight thick horizontal bar of hammered black wrought iron with a thin thorned iron vine wound around it, running from the left edge of the picture to the right edge. Empty green screen above and below it."),
    "ui_crest": (OILS.format("ancient, worn and dirty") + "A symmetrical heraldic emblem seen straight on: a tall cut dark turquoise crystal held by two spread wings of thorned tarnished silver, wide and low." + on(MAGENTA), 1344, 768),
}

# The sheet of sixteen heroes sets the hand and the palette of every portrait (docs/ART.md): the others are painted
# over one of them, (row, column).
HEROES = {
    "face_elf_0": (2, 0), "face_elf_1": (2, 1), "face_elf_2": (2, 2), "face_elf_3": (2, 3),
    "face_glimmerkin_0": (1, 0), "face_glimmerkin_1": (0, 1), "face_glimmerkin_2": (0, 2), "face_glimmerkin_3": (1, 3),
    "folk_elara": (1, 1), "folk_hemlock": (0, 2), "folk_barkeep": (0, 1), "folk_hooded_figure": (3, 0), "folk_guard": (1, 2),
    "folk_maren": (1, 1), "folk_bard": (0, 3),
}


def reference(name):
    """The hero a portrait is painted over."""
    from PIL import Image
    if name not in HEROES:
        return None
    sheet, (row, col) = Image.open(RAW / "heroes_sheet.png").convert("RGB"), HEROES[name]
    w = sheet.width / 4
    return sheet.crop((round(col * w) + 2, round(row * w) + 2, round(col * w + w) - 2, round(row * w + w) - 2)).resize((768, 768), Image.LANCZOS)


def chosen(args):
    if not args:
        return [n for n in PAINTINGS if not (RAW / f"{n}.png").exists()]
    return [n for n in PAINTINGS if any(n.startswith(a) for a in args)]


def paint(names, seed=0):
    import torch
    from diffusers import Flux2KleinPipeline
    from diffusers.hooks import apply_group_offloading
    RAW.mkdir(parents=True, exist_ok=True)
    half = torch.bfloat16
    roomy = torch.cuda.mem_get_info()[0] > 10e9

    def place(part):
        if roomy:
            return part.to("cuda")
        apply_group_offloading(part, onload_device=torch.device("cuda"), offload_type="leaf_level", use_stream=True, low_cpu_mem_usage=True)
        return part

    reader = Flux2KleinPipeline.from_pretrained(MODEL, transformer=None, vae=None, torch_dtype=half)
    place(reader.text_encoder)
    read = {}
    with torch.no_grad():
        for i in range(0, len(names), 3):
            some = names[i:i + 3]
            for n, e in zip(some, reader.encode_prompt([PAINTINGS[n][0] for n in some], device="cuda")[0]):
                read[n] = e[None].cpu()
    del reader
    gc.collect()
    torch.cuda.empty_cache()
    print(f"{len(names)} prompts read", flush=True)
    painter = Flux2KleinPipeline.from_pretrained(MODEL, text_encoder=None, tokenizer=None, torch_dtype=half)
    place(painter.transformer)
    painter.vae.to("cuda")
    painter.vae.enable_tiling()
    painter.set_progress_bar_config(disable=True)
    for n in names:
        t, (_, w, h) = time.time(), PAINTINGS[n]
        after = reference(n)
        out = painter(image=[after] if after else None, prompt_embeds=read[n].to("cuda"), width=w, height=h, num_inference_steps=4, guidance_scale=1.0,
                      generator=torch.Generator("cuda").manual_seed(seed or zlib.crc32(n.encode()))).images[0]
        out.save(RAW / f"{n}.png")
        print(f"{n}  {time.time() - t:.1f} s", flush=True)


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--list" in args:
        print("\n".join(PAINTINGS))
    else:
        seed = next((int(a.split("=")[1]) for a in args if a.startswith("--seed=")), 0)
        paint(chosen([a for a in args if not a.startswith("--")]), seed)
