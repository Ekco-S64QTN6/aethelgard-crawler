#!/usr/bin/env python3
"""Make the game's sheets in assets/art/ from the raw paintings (tools/paint.py, docs/ART.md).

    python3 -I tools/pack_art.py [sheet ...]      all of them, or those named: masonry paving creatures bestiary wilds
                                                  portals fittings treasures faces scenes interface

Walls and floors are made to join: every tile of a theme gets the same edges, cut along the line where two
paintings differ least, so any two may stand side by side. Everything else is cut off its coloured screen, or out of the dark if it shines.
"""
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd

RAW = Path(os.environ.get("PAINT_DIR", Path.home() / ".cache/aethelgard-art/raw"))
OUT = Path(__file__).resolve().parent.parent / "assets/art"
THEMES = ["aeridor", "tunnels", "bones", "forge", "deep", "heart"]
WALL_LIGHT = {"aeridor": 74, "tunnels": 66, "bones": 72, "forge": 72, "deep": 70, "heart": 66}
# What a region's stone is tinged with, and how far: the painter likes moss everywhere.
TINGE = {"aeridor": ((0.97, 1.0, 1.06), 0.35), "tunnels": ((1.14, 1.0, 0.84), 0.5), "bones": ((1.18, 1.0, 0.76), 0.6),
         "forge": ((1.24, 0.95, 0.8), 0.6), "deep": ((1.0, 0.93, 1.18), 0.55), "heart": ((1.3, 0.88, 0.84), 0.4)}
LUM = np.array([0.3, 0.59, 0.11], np.float32)


def load(name, size=None):
    img = Image.open(RAW / f"{name}.png").convert("RGB")
    return np.asarray(img.resize((size, size), Image.LANCZOS) if size else img, np.float32)


def save(name, a, quality=84, **how):
    a = np.clip(np.round(a), 0, 255).astype(np.uint8)
    (OUT / name).parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(a).save(OUT / name, quality=quality, method=6, **how)
    print(f"  {name}  {a.shape[1]} x {a.shape[0]}  {(OUT / name).stat().st_size // 1024} KB")


# ── Walls, floors and ceilings ───────────────────────────────────────────

def even(a, light, flat=0.65):
    """The same light all over (a painted glow in the middle of a wall repeats with every block), at a mean of `light`."""
    lum = a @ LUM
    soft = nd.gaussian_filter(lum, a.shape[0] / 5, mode="reflect")
    a = a * ((lum.mean() / np.maximum(soft, 8)) ** flat)[..., None]
    return a * (light / (a @ LUM).mean())


def tinged(a, theme):
    """The theme's own cast over the painter's colours; fire, rust and crystal keep theirs."""
    (tint, k), lum = TINGE[theme], (a @ LUM)[..., None]
    vivid = np.clip((a.max(axis=2) - a.min(axis=2) - 40) / 70, 0, 1)[..., None] * (a[..., :1] > a[..., 1:2] * 1.1)
    k = k * (1 - vivid)
    return a * (1 - k) + lum * np.array(tint, np.float32) * k


def seam(a, b):
    """Where to change from a to b (both h x o): per row the column of least difference, from the middle to the middle."""
    h, o = a.shape[:2]
    cost = nd.gaussian_filter(((a - b) ** 2).sum(axis=2), 1.2)
    cost[:3] += 1e9 * (np.abs(np.arange(o) - o // 2) > 0)
    cost[-3:] += 1e9 * (np.abs(np.arange(o) - o // 2) > 0)
    total = cost.copy()
    for y in range(1, h):
        up = total[y - 1]
        total[y] += np.minimum(np.minimum(np.r_[1e18, up[:-1]], up), np.r_[up[1:], 1e18])
    path = np.zeros(h, int)
    path[-1] = o // 2
    for y in range(h - 2, -1, -1):
        x = path[y + 1]
        lo = max(0, x - 1)
        path[y] = lo + int(np.argmin(total[y, lo:x + 2]))
    return path


def join(a, strip):
    """The tile a with the strip's left half at its right edge and the strip's right half at its left edge."""
    a = a.copy()
    o = strip.shape[1] // 2
    x = np.arange(o)[None, :]
    right, left = a[:, -o:], a[:, :o]
    k = np.clip((x - seam(right, strip[:, :o])[:, None]) / 5 + 0.5, 0, 1)[..., None]
    a[:, -o:] = right * (1 - k) + strip[:, :o] * k
    k = np.clip((x - seam(strip[:, o:], left)[:, None]) / 5 + 0.5, 0, 1)[..., None]
    a[:, :o] = strip[:, o:] * (1 - k) + left * k
    return a


def tiles(pictures, both, o=88):
    """Paintings of one theme as tiles with common edges: left and right, and top and bottom too for a floor."""
    size = pictures[0].shape[0]
    at = size // 2 - o
    strip = pictures[0][:, at:at + 2 * o].copy()
    done = [join(p, strip) for p in pictures]
    if both:
        flip = lambda p: p.transpose(1, 0, 2)
        strip = flip(done[0])[:, at:at + 2 * o].copy()
        done = [flip(join(flip(p), strip)) for p in done]
    return done


def small(a, size=512):
    a = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    return np.asarray(a.filter(ImageFilter.UnsharpMask(1.2, 60, 2)), np.float32)


def sheet(cells, cols):
    rows = [np.concatenate(cells[i:i + cols], axis=1) for i in range(0, len(cells), cols)]
    return np.concatenate(rows, axis=0)


def masonry():
    cells = []
    for t in THEMES:
        cells += tiles([even(tinged(load(f"wall_{t}_{i}"), t), WALL_LIGHT[t]) for i in range(4)], False)
    save("masonry.webp", sheet([small(c) for c in cells], 4), 80)


def paving():
    cells = []
    for t in THEMES:
        cells += tiles([even(tinged(load(f"floor_{t}_{i}"), t), WALL_LIGHT[t] * 0.92) for i in range(2)], True)
        cells += tiles([even(tinged(load(f"ceil_{t}"), t), WALL_LIGHT[t] * 0.85)], True)
    save("paving.webp", sheet([small(c) for c in cells], 3), 80)


# ── Cut-outs ─────────────────────────────────────────────────────────────

def cut(a):
    """A subject off its green or magenta screen: -> h x w x 4. Shadows on the screen go with it, and so does the
    screen's light on the subject."""
    edge = np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    green = np.median(edge[:, 1]) > np.median(edge[:, 0])
    def key(c):                                                         # how much screen is in a colour
        return c[..., 1] - np.maximum(c[..., 0], c[..., 2]) if green else np.minimum(c[..., 0], c[..., 2]) - c[..., 1]
    def level(c):
        return c[..., 1] if green else np.minimum(c[..., 0], c[..., 2])
    k = key(a)
    pure = np.median(key(edge) / np.maximum(level(edge), 1))
    share = k / np.maximum(level(a), 6) / pure                          # the same in the light and in a shadow
    sure = share > 0.8
    # the screen as it is lit here
    weight = nd.gaussian_filter((sure & (k > np.median(key(edge)) * 0.75)).astype(np.float32), 30) + 1e-4
    field = np.stack([(nd.gaussian_filter(np.where(sure & (k > np.median(key(edge)) * 0.75), a[..., c], 0), 30) + np.median(edge[:, c]) * 1e-4) / weight for c in range(3)], axis=2)
    linear = np.clip(1 - k / np.maximum(key(field), 20), 0, 1)
    solid = nd.binary_opening(share < 0.45, iterations=1)
    close = nd.binary_dilation(solid, iterations=3)
    alpha = np.where(close, linear, np.minimum(linear, np.clip((0.8 - share) / 0.35, 0, 1)))
    alpha = np.clip((alpha - 0.06) / 0.86, 0, 1).astype(np.float32)
    alpha[:10] = alpha[-10:] = alpha[:, :10] = alpha[:, -10:] = 0         # the painting's own edge
    # no crumbs: keep the subject and whatever is of some size
    label, n = nd.label(alpha > 0.35)
    if n > 1:
        size = np.bincount(label.ravel())
        size[0] = 0
        alpha[np.isin(label, np.flatnonzero(size < size.max() * 0.004))] = 0
    m = np.maximum(alpha, 0.15)[..., None]
    out = np.clip((a - (1 - m) * field) / m, 0, 255)
    r, g, b = out[..., 0], out[..., 1], out[..., 2]
    if green:
        out[..., 1] = np.minimum(g, 0.28 * np.maximum(r, b) + 0.72 * (r + b) / 2)
    else:
        over = np.clip(np.minimum(r, b) - g, 0, None)
        out[..., 0], out[..., 2] = r - over, b - over
    return bleed(np.dstack([out, alpha * 255]))


def glow(a):
    """Something that shines, out of the dark: as solid as it is bright."""
    m = a.shape[0] // 24                                                # a painted picture may have a painted edge
    a = a[m:-m, m:-m]
    top = nd.gaussian_filter(a.max(axis=2), 0.7)
    floor = np.percentile(top, 60) + 10
    alpha = np.clip((top - floor) / 95, 0, 1) ** 0.75
    return bleed(np.dstack([np.clip(a / np.maximum(alpha, 0.25)[..., None] ** 0.5, 0, 255), alpha * 255]))


def bleed(a):
    """The colour of the nearest solid pixel under the clear ones, so that shrinking a picture brings in no fringe."""
    i = nd.distance_transform_edt(a[..., 3] < 200, return_distances=False, return_indices=True)
    clear = a[..., 3] < 24
    a[clear, :3] = a[i[0], i[1], :3][clear]
    return a


def fit(a, size, foot=True, margin=0.02, fill=False):
    """Trimmed and centred in a square of `size` (foot: standing on its lower edge)."""
    ys, xs = np.nonzero(a[..., 3] > 30)
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    h, w = a.shape[:2]
    room = size * (1 - 2 * margin)
    k = room / max(h, w)
    nw, nh = (round(room), round(room)) if fill else (max(1, round(w * k)), max(1, round(h * k)))
    flat = a.copy()
    flat[..., :3] *= a[..., 3:] / 255                                   # shrink colour and cover together
    parts = [np.asarray(Image.fromarray(flat[..., c]).resize((nw, nh), Image.LANCZOS)) for c in range(4)]
    cover = np.clip(parts[3], 0, 255)
    rgb = np.dstack(parts[:3]) / np.maximum(cover, 1)[..., None] * 255
    out = np.zeros((size, size, 4), np.float32)
    x, y = (size - nw) // 2, size - nh - round(size * margin) if foot else (size - nh) // 2
    out[y:y + nh, x:x + nw] = np.dstack([np.clip(rgb, 0, 255), cover])
    return out


def sharpen(a, amount=55):
    rgb = Image.fromarray(np.clip(a[..., :3], 0, 255).astype(np.uint8)).filter(ImageFilter.UnsharpMask(1.3, amount, 2))
    return np.dstack([np.asarray(rgb, np.float32), a[..., 3]])


FAMILIES = "undead construct beast ooze dragon elemental demon insect plant horror giant humanoid".split()


def stand(name, size=448, foot=True, margin=0.02):
    a = load(name)
    dark = np.median(a[30:60].max(axis=2)) < 45                                # what shines is painted in the dark
    return sharpen(fit(glow(a) if dark else cut(a), size, foot, margin))


def alive(name, foot=True):
    """A creature, its colours a little faded: torchlight brings them out again."""
    a = stand(name, foot=foot).astype(np.float32)
    lum = (a[..., :3] @ LUM)[..., None]
    a[..., :3] = lum + (a[..., :3] - lum) * 0.78
    return a


def creatures():
    # the torch and the crystal hang on a wall, with stone round them
    cells = [alive(f"family_{f}") for f in FAMILIES] + [stand("chest"), stand("chest_open"), stand("sconce", foot=False, margin=0.2), stand("crystal", foot=False, margin=0.16)]
    save("creatures.webp", sheet(cells, 4), 86)


def bestiary():
    save("bestiary.webp", sheet([alive(f"beast_{i:02d}", foot=i not in (1, 5, 10, 15)) for i in range(16)], 4), 86)


def wilds():
    flying = (1, 2, 5, 15)
    save("wilds.webp", sheet([alive(f"wild_{i:02d}", foot=i not in flying) for i in range(30)], 6), 86)


def portals():
    solid = lambda n, light: np.dstack([small(even(load(n), light, 0.25)), np.full((512, 512), 255, np.float32)])
    cells = [solid("door_aeridor", 70), solid("door_wood", 58), solid("door_iron", 56), solid("stairs_up", 62), solid("stairs_down", 52),
             fit(cut(load("portcullis")), 512, fill=True, margin=0), fit(cut(load("lift")), 512, margin=0), np.zeros((512, 512, 4), np.float32)]
    save("portals.webp", sheet(cells, 4), 84)


def tone(a, fn):
    a = a.copy()
    lum = (a[..., :3] @ LUM)[..., None] / 255
    a[..., :3] = np.clip(fn(a[..., :3], lum), 0, 255)
    return a


def fittings():
    """lever up, down · button out, pressed · lock, writing · seal shut, awake, spent · plate · pit · (none)"""
    s, ley = 320, np.array([70, 215, 205], np.float32)
    yy, xx = np.mgrid[0:s, 0:s] / (s - 1) - 0.5
    near = lambda r: np.clip(1.25 - np.hypot(xx, yy) / r, 0, 1)[..., None]
    lever, button = fit(cut(load("lever")), s, False, 0.2), fit(cut(load("button")), s, False, 0.3)
    seal = fit(cut(load("seal")), s, False, 0.14)
    cells = [lever, lever[::-1], button, tone(button, lambda c, l: c * 0.8 + ley * near(0.17) * (0.25 + l)),
             fit(cut(load("keyhole")), s, False, 0.24), fit(cut(load("inscription")), s, False, 0.16),
             seal, tone(seal, lambda c, l: c * 0.85 + ley * near(0.34) * (0.75 - l) * 0.8), tone(seal, lambda c, l: l * np.array([92, 90, 86])),
             fit(cut(load("plate")), s, False, 0.1), fit(cut(load("pit")), s, False, 0.02), np.zeros((s, s, 4), np.float32)]
    save("fittings.webp", sheet([sharpen(c) for c in cells], 4), 86)


ITEMS = "weapon bow staff armor head boots accessory potion ether elixir herb gem key page shard torch coin bag bandage mace axe dagger greatsword spear wand orb robe hood crown amulet".split()


STANDING = "armor head boots accessory potion ether elixir herb gem page shard coin bag bandage orb robe hood crown".split()   # the others lie


def treasures():
    def bright(a):                                                      # small on the floor and in the lists, they must be read at a glance
        lum = (a[..., :3] @ LUM)[a[..., 3] > 200]
        k = np.clip(135 / max(np.percentile(lum, 75), 1), 1, 2)
        return np.dstack([255 * (1 - (1 - a[..., :3] / 255) ** k), a[..., 3]])
    cells = [bright(stand(f"item_{n}", 160, n in STANDING, 0.04)) for n in ITEMS]
    save("treasures.webp", sheet(cells, 5), 88)


def faces():
    def framed(a):
        a = 255 * (np.clip(a, 0, 255) / 255) ** 1.12                     # a little deeper into the dark
        return np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize((360, 360), Image.LANCZOS), np.float32)
    art = np.asarray(Image.open(RAW / "heroes_sheet.png").convert("RGB"), np.float32)
    h = art.shape[0] / 4
    cell = lambda r, c: art[round(r * h) + 2:round(r * h + h) - 2, round(c * h) + 2:round(c * h + h) - 2]
    def both(name, cells):                                              # and once more for the thumbnails: a browser shrinks them badly
        save(f"{name}.webp", sheet(cells, 4), 86)
        small = [np.asarray(Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)).resize((108, 108), Image.LANCZOS), np.float32) for c in cells]
        save(f"{name}_small.webp", sheet(small, 4), 88)
    both("heroes", [framed(cell(r, c)) for r in range(4) for c in range(4)])
    # the other portraits lean towards the sheet's tones, its contrast and its warmth
    look = art[::4, ::4].reshape(-1, 3)
    def toned(a):
        lum, want = a @ LUM, look @ LUM
        steps = np.linspace(0, 100, 33)
        new = np.interp(lum, np.maximum.accumulate(np.percentile(lum, steps) + np.arange(33) * 1e-3), np.percentile(want, steps))
        tint = look.mean(axis=0) / want.mean()
        new = lum * 0.6 + new * 0.4
        return (a - lum[..., None]) * 0.9 + new[..., None] * (0.35 + 0.65 * tint)
    both("kin", [framed(toned(load(f"face_{k}_{i}"))) for k in ("elf", "glimmerkin") for i in range(4)])
    folk = "elara hemlock barkeep hooded_figure guard maren bard".split()
    both("folk", [framed(toned(load(f"folk_{n}"))) for n in folk] + [np.zeros((360, 360, 3), np.float32)])


def scenes():
    for n in "title square hearth store shrine hut elara tower descend".split():
        save(f"scenes/{n}.webp", load(f"scene_{n}"), 82)


def interface():
    leather = tiles([even(load("ui_leather"), 17, 0.9)], True)[0]
    save("leather.webp", small(leather, 420), 78)
    # the frame: one corner turned over for the other three, and between them the long bar, whose vine runs back on itself
    corner, bar = cut(load("ui_corner")), cut(load("ui_bar"))
    def middle(cover):                                                  # of a bar: where it is thickest
        solid = nd.uniform_filter1d((cover > 128).mean(axis=1), 31)
        return int(np.argmax(solid))
    n, out, back = 1024, 250, 76                                        # painted pixels in a corner, and outside its bars
    y, x = middle(corner[:, 700:900, 3]), middle(corner[700:900, :, 3].T)
    y2 = middle(bar[:, n // 2 - 200:n // 2 + 200, 3])
    pad = lambda a: np.pad(a, ((back, back), (back, back), (0, 0)))
    square = pad(corner)[y:y + out, x:x + out]
    run = bar[y2 - back:y2 - back + out, n // 2 - 250:n // 2]
    run[150:] = 0
    run = np.concatenate([run, run[:, ::-1]], axis=1)
    def shrink(a, w, h):
        flat = np.dstack([a[..., :3] * a[..., 3:] / 255, a[..., 3]])
        parts = np.dstack([np.asarray(Image.fromarray(flat[..., c].astype(np.float32)).resize((w, h), Image.LANCZOS)) for c in range(4)])
        return np.dstack([parts[..., :3] / np.maximum(parts[..., 3:], 1) * 255, parts[..., 3]])
    square, run = shrink(square, 128, 128), shrink(run, 256, 128)
    frame = np.zeros((512, 512, 4), np.float32)
    frame[:128, :128], frame[:128, 128:384], frame[128:384, :128] = square, run, run.transpose(1, 0, 2)
    frame = np.where(frame[:, ::-1, 3:] > frame[..., 3:], frame[:, ::-1], frame)
    frame = np.where(frame[::-1, :, 3:] > frame[..., 3:], frame[::-1], frame)
    save("frame.webp", bleed(frame), 90)
    crest = cut(load("ui_crest"))
    ys, xs = np.nonzero(crest[..., 3] > 30)
    crest = crest[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    w = 640
    save("crest.webp", np.asarray(Image.fromarray(np.clip(crest, 0, 255).astype(np.uint8)).resize((w, round(w * crest.shape[0] / crest.shape[1])), Image.LANCZOS)), 88)


SHEETS = dict(masonry=masonry, paving=paving, creatures=creatures, bestiary=bestiary, wilds=wilds, portals=portals, fittings=fittings,
              treasures=treasures, faces=faces, scenes=scenes, interface=interface)

if __name__ == "__main__":
    wanted = sys.argv[1:] or list(SHEETS)
    for n in wanted:
        SHEETS[n]()
